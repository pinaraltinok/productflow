# ProductFlow

ProductFlow helps Technical Product Owners prioritize tasks, move work through
a Kanban board and upload project documents. Azure serves the application
and stores tasks. AWS processes each uploaded document asynchronously.

## Live Application

[Open ProductFlow](https://productflowwebpinar.z1.web.core.windows.net/) with
an account in the configured Microsoft Entra tenant while the demo is online.

**Demo video** — https://youtu.be/Vzlrwc8AjeY

[English recording guide](docs/demo-script.md) · [Sign-in preview](docs/preview/login.png) · [Dashboard with sample tasks](docs/preview/dashboard.png)

## Features

- Task creation, status updates and deletion with confirmation
- A priority-sorted backlog of tasks waiting to start
- Projects with task counts and filtered board and document views
- Kanban board and task prioritization
- Dashboard and task statistics
- Upload, list, link and download documents in the shared workspace
- Persistent cloud database
- Event-driven document processing
- Automated CI/CD pipeline

## Cloud Architecture

```mermaid
flowchart TD
    U[User] --> F

    subgraph Azure
        F[Azure Storage - React Frontend]
        API[Azure Functions - Python REST API]
        DB[Azure Cosmos DB]
        MI[Managed Identity]
        TF[Terraform Remote State]

        ID[Microsoft Entra ID]
        KV[Azure Key Vault]
        F -->|MSAL sign-in| ID
        ID -->|Delegated access token| F
        F -->|HTTPS Bearer token| API
        API -->|Easy Auth| ID
        MI -->|Resolve secret references| KV
        API -->|Authentication| MI
        MI -->|Authorized access| DB
    end

    subgraph AWS
        S3[Amazon S3]
        L[AWS Lambda]
        CW[Amazon CloudWatch]

        S3 -->|Object Created Event| L
        L --> CW
    end

    API -->|Document Upload| S3
    F -->|Successful actions| GA[Google Analytics 4]

    subgraph DevOps
        GH[GitHub Repository]
        CI[Continuous Integration]
        CD[Continuous Deployment]
        T[Automated API Tests]
        IAC[Terraform]

        GH --> CI
        CI -->|Same-repository PR after review| PL[Terraform plans]
        CI -->|Successful push to main| CD
        CD --> T
    end

    CD -->|OIDC| F
    CD -->|OIDC| API
    PL -->|OIDC| TF
    PL -->|OIDC| AWS
    IAC --> TF
    IAC -.-> Azure
    IAC -.-> AWS
```

## Why these services

| Location | Component | Design choice |
|---|---|---|
| Azure, Sweden Central | Storage static website | Serves the React and TypeScript build without a running web server. |
| Azure, Sweden Central | Python 3.12 Functions on Consumption | Handles HTTP requests on demand and uses managed identity for Azure resources. |
| Azure, Sweden Central | Cosmos DB for NoSQL | Persists task documents by ID with 400 RU/s shared database throughput under the free tier. |
| Azure | Entra ID, Easy Auth and Key Vault | Centralizes sign-in, token validation and runtime credential access. |
| AWS, eu-north-1 | Private S3 bucket | Stores files separately from task records and emits object creation events. |
| AWS, eu-north-1 | Lambda and CloudWatch | Logs upload metadata without a polling worker. The API acknowledges S3 uploads independently of Lambda completion. |
| Google Analytics 4 | Web stream | Reports successful actions in Realtime without custom event parameters. |

## Repository Structure

```text
productflow/
├── .github/workflows/
│   ├── ci.yml
│   └── deploy.yml
├── backend/
├── docs/screenshots/
├── frontend/
├── infra/
│   ├── bootstrap/
│   ├── azure/
│   └── aws/
├── lambda/
├── tests/
└── README.md
```

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET, POST | /api/projects | List or create projects |
| GET | /api/tasks | List tasks |
| POST | /api/tasks | Create a task |
| PATCH | /api/tasks/{id} | Update status or project assignment |
| DELETE | /api/tasks/{id} | Delete a task |
| GET | /api/documents | List existing uploads and their links |
| POST | /api/documents | Upload a file with an optional project or task targetId |
| PATCH | /api/documents | Set or clear the targetId for a document key |
| GET | /api/documents/download?key=... | Download a file through the authenticated API |

Create a project in **Projects**. Select **View tasks** to open its board,
or assign an existing task using its project selector. The paperclip on a
task opens its documents. **Link to** lets you assign a new upload to one
project or one task. Use the selector beside an existing file to relink it.
A project filter includes documents linked to its tasks. Deleting a task
leaves its files visible under **Unlinked**.

Projects and links share the Cosmos DB container with tasks and use a
`kind` field. Legacy tasks have no kind. The API lists S3 keys in the
original `documents/<uuid>-<filename>` format, including earlier uploads.
Apply the reviewed backend IAM policy change before deploying these routes.

## Multi-Cloud Integration

Azure Functions provides the REST API and connects
to Azure Cosmos DB for persistent task management.

Uploaded documents are stored in Amazon S3.
Each upload triggers an AWS Lambda function,
which logs document metadata to Amazon CloudWatch.

Azure and AWS resources are provisioned using
Terraform with remote state stored in Azure Storage.

## Live verification

On 13 December 2026, a signed-in user uploaded a 28-byte test file.
S3 recorded the object at 16:14:37 Istanbul time. The Lambda log in
CloudWatch contained the same object key at 16:14:38. GA4 Realtime
showed one `document_uploaded` event and one `task_created` event.
The frontend also tracks `task_status_changed` and `task_deleted`.
Custom events carry the action name only.

## Costs and budgets

These figures cover 1–13 December 2026. Azure Cost Analysis showed a
combined total below USD 0.01 for `productflow-app-rg` and
`productflow-tfstate-rg` on the Azure for Students subscription.
The table uses the more precise Azure API result and the AWS account
budget report. AWS Cost Explorer also displayed USD 0.00 across nine
services in the selected report. Billing data can lag behind usage.

| Source | Reported spend (USD) | Monthly alert budget (USD) |
|---|---:|---:|
| Azure Cost Management, month-to-date pre-tax cost | 0.000559344 | 5 |
| AWS Budgets, actual spend | 0.00 | 5 |

The expected cost for a short classroom demo is under USD 1, assuming
Cosmos DB free tier coverage, small test files, light traffic and prompt
cleanup. The estimate excludes unrelated workloads. Azure has two USD 5
budgets at different scopes. The billing account budget shown below,
`ProductFlow-Azure-Budget`, alerts at 80% and 100% of actual spend.
The additional Terraform subscription budget, `productflow-monthly`, was
added after initial provisioning. It and the AWS budget alert at 85% and
100% of actual spend and 100% of forecast spend. Alerts do not stop spending.

### Azure Cost Analysis

![December 2026 Azure cost below USD 0.01 for both ProductFlow resource groups](docs/screenshots/azure-cost.png)

### AWS Cost Explorer

![AWS Cost Explorer showing USD 0.00 for 1–13 December 2026 across nine services](docs/screenshots/aws-cost.png)

## Deployment

### Redeploy the existing application

1. Use Node.js 22, Python 3.12 and Terraform 1.17.3. Run the following checks
   from the repository root in an activated Python virtual environment.

   ```bash
   npm --prefix frontend ci
   npm --prefix frontend run lint
   npm --prefix frontend run build
   python -m pip install -r backend/requirements.txt
   python -m unittest discover -s tests -p test_authorization.py -v
   terraform fmt -check -recursive infra
   ```

2. Open a same-repository pull request to `main`. Review the proposed code,
   approve the protected plan jobs and inspect **all three plan summaries**.
   A successful job can still propose infrastructure changes.
3. Merge the reviewed change. After CI passes on the push to `main`,
   [the deployment workflow](.github/workflows/deploy.yml) builds the frontend
   with `VITE_API_URL` and `VITE_GA_MEASUREMENT_ID`, uploads it to the
   `$web` container and publishes the Python API using a remote build.
   Lambda and infrastructure changes require a separate Terraform apply.
4. Confirm the API rejects anonymous requests. Sign in, create a task,
   reload to check persistence and upload a small file. Match the S3 key
   against the Lambda log and check the GA4 Realtime event list.

### Provision a separate environment

The repository contains deployment-specific identifiers. Replace the Azure
subscription, globally unique resource names, backend coordinates and OIDC
subjects before initializing Terraform. Update the corresponding values in
[MSAL](frontend/src/authConfig.ts), [Cosmos DB](backend/database.py),
[S3](backend/storage.py), the workflows and [integration tests](tests/test_api.py).
Set the new frontend origin in CORS and Entra, and use the new GA4 stream ID.

1. Set account budget alerts before provisioning. Sign in with Azure CLI and
   configure an AWS profile with provisioning permissions. Confirm the target
   accounts with `az account show` and `aws sts get-caller-identity`.
   Check Cosmos DB free tier eligibility and configure the manual items below.
2. For a new state account only, temporarily move the bootstrap
   `backend.tf` outside its module, initialize with local state and review
   and apply the bootstrap plan. Grant the operator Storage Blob Data
   Contributor on the state container, restore the backend file and run
   `terraform -chdir=infra/bootstrap init -migrate-state`. Protect local
   state copies. Existing installations use normal initialization.
3. Each stack uses a distinct blob in the private `tfstate` container.
   Review each plan before applying it. The following example provisions AWS.
   Reuse the sequence for Azure after preparing its inputs.

   ```bash
   terraform -chdir=infra/aws init
   terraform -chdir=infra/aws validate
   terraform -chdir=infra/aws plan -out=review.tfplan
   terraform -chdir=infra/aws apply review.tfplan
   ```

4. Set `TF_VAR_budget_email` privately. Use `TF_VAR_developer_object_id`
   when the operator differs from the intended developer. Initialize
   `infra/azure`. For first-time setup, stage the vault, vault officer
   assignment and Functions storage before the Function App. Use a reviewed
   initial plan targeting `azurerm_key_vault.secrets`,
   `azurerm_role_assignment.vault_admin` and `azurerm_storage_account.functions`.
   Populate the four secrets listed under Security, then run the full Azure
   plan and apply. Check all five references after RBAC takes effect.
5. Configure the GitHub variables below and follow the application deployment
   steps. Remove saved plan files after use because they can contain sensitive data.

### Manual setup and rationale

| Item outside Terraform | Reason and setup |
|---|---|
| Entra SPA and API registrations | Tenant consent and redirect URIs are managed in Entra. Register the frontend origin as a SPA, expose `access_as_user` on the API, request v2 access tokens and grant the SPA delegated access. Easy Auth was configured in the portal first and is now represented in Terraform. |
| GitHub deployment identity and Azure access | The existing Entra application and main-branch federated credential bootstrap deployment access. The service principal has Contributor on the application resource group. Set `deployment_principal_id` to its **object ID** in a new environment. Terraform manages the additional blob data role on `$web` and the separate PR identities. |
| CloudWatch log group | Lambda automatically created `/aws/lambda/productflow-lambda` on first use through its execution role. This let the demo capture upload metadata without a separate provisioning step. The log group is outside Terraform state. Review retention and remove it separately after the demo. |
| GitHub environment, reviewers and settings | Repository administrators control which reviewed commits may access state. |
| AWS access key, Entra credential and vault values | Issue credentials separately and place them directly in Key Vault to keep values out of source files. Terraform manages the IAM user, vault and reference names. |
| AWS budget and notifications | The account-level budget was configured separately to cover usage across the account. Terraform manages the Azure subscription budget. |
| Azure billing account budget | The billing account alert is configured separately to monitor billing-level costs independently of the Terraform subscription stack. |
| GA4 property and web stream | The project owner configured the property, website URL and reporting preferences in Analytics. |
| State bootstrap and operator access | The storage backend and the operator's access must exist before remote initialization. Terraform manages the storage resources. |

## CI/CD Pipeline

[PR #3](https://github.com/pinaraltinok/productflow/pull/3) shows the
[checks and Terraform plans](https://github.com/pinaraltinok/productflow/actions/runs/49118106825),
[main checks](https://github.com/pinaraltinok/productflow/actions/runs/49118487591)
and [production deployment](https://github.com/pinaraltinok/productflow/actions/runs/49118521712).

### Continuous integration
- Frontend lint and build
- Python dependency and syntax validation
- Terraform validation and plans for same-repository pull requests to main

### Configure PR plans before enabling federation

Create the GitHub environment `terraform-plan` with required review by a trusted
maintainer. Review the exact PR commit, including workflows and providers,
before approving it. The plan identity can read sensitive Terraform state.
Fork PRs run offline checks only. Restrict repository write access to trusted
contributors. Both trusts use the repository's numeric owner and repository IDs
and the environment name. Update both subjects if the repository moves.

After reviewing and applying the bootstrap and AWS stacks as an administrator,
configure the following GitHub environment settings.

| Setting | Source |
|---|---|
| Variable `AZURE_PLAN_CLIENT_ID` | Bootstrap output `azure_plan_client_id` |
| Variable `AWS_PLAN_ROLE_ARN` | AWS output `aws_plan_role_arn` |
| Variable `AZURE_DEVELOPER_OBJECT_ID` | Original developer's Entra object ID for existing role assignments |
| Secret `BUDGET_EMAIL` | Current Azure budget recipient |

Keep `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` and the main deployment
identity `AZURE_CLIENT_ID` as repository variables. The PR workflow uses a
separate Azure identity to read state for all three stacks without locking.
Bootstrap and Azure plans use `-refresh=false` to avoid reading live application
keys. AWS uses OIDC to refresh resource metadata. Run a full, locked plan
with fresh cloud data before any manual infrastructure change.

### Continuous deployment
- GitHub Actions presents a short-lived OpenID Connect (OIDC) token to Azure.
  Entra verifies the repository and branch against the federated credential.
- The frontend upload uses `--auth-mode login` with the Azure CLI session.
  Terraform grants Storage Blob Data Contributor on the static website's
  `$web` container. PR #3 used OIDC for Azure login and still used key mode
  for the blob upload. The switch to login mode follows that run.
- Backend remote build and deployment
- Anonymous and invalid-token API checks after deployment

## Testing

Run the authorization unit tests from the repository root with backend dependencies installed.

```bash
python -m unittest discover -s tests -p test_authorization.py -v
```

The integration suite defaults to the live API. Without a token it checks
only the 401 responses. To enable the other tests, supply a short-lived
delegated ProductFlow access token with the `access_as_user` scope through
`PRODUCTFLOW_ACCESS_TOKEN` in the current process. Only use a trusted
`API_URL`. The tests create and remove a task and leave a document in S3.
Never commit a token or store it in GitHub Actions.

```bash
python -m pip install pytest requests
python -m pytest tests -v
```

## Security

- Easy Auth requires Entra authentication and restricts the calling application.
  The API checks the delegated `access_as_user` scope on every route.
- Azure verified five resolved Key Vault references on 13 December 2026.
  The function identity reads two AWS credentials, the Microsoft identity
  provider secret and one storage connection shared by `AzureWebJobsStorage`
  and `AzureWebJobsDashboard`. Secret values are provisioned separately
  from Terraform to avoid writing the values into configuration or plans.
  Before deploying, populate the vault with `aws-access-key-id`,
  `aws-secret-access-key`, `azure-storage-connection-string` and
  `microsoft-provider-authentication-secret` using the matching credentials.
  AzureRM omitted the legacy dashboard setting during refresh, so Terraform
  ignores subsequent changes to that entry. Check its reference status in
  Azure alongside the other four after deployments.
- HTTPS communication
- Private Amazon S3 bucket
- Azure Managed Identity for database access
- The backend policy limits GetObject and PutObject to `documents/*` and
  ListBucket to requests with the exact prefix `documents/`. It grants no deletion.
- GitHub OIDC authentication
- Sensitive configuration excluded from Git
- Remote Terraform state management

## Known Limitations

- All authorized workspace users can see tasks and download documents.
  Projects organize content and do not enforce separate access permissions.
- Azure Functions uses Key Vault references for long-lived AWS credentials.
- Document deletion is not implemented.
- Uploaded test documents require manual cleanup.
- Automated infrastructure deployment is not
  included in the CD pipeline.

## Cleanup after recording

Confirm that the video and cost evidence are saved. Back up required data,
empty the project bucket and remove manually issued IAM access keys before
destroying the user. Review `terraform plan -destroy` and run
`terraform destroy` in the AWS and Azure application stacks separately.
Keep the state account available until both operations finish. Migrate
bootstrap state to a protected location before removing its own backend.
Review remaining manual registrations, log groups and budgets separately.

## Contribution

**Pınar Altınok** developed the React frontend and Python API, integrated
Entra ID and GA4, provisioned Azure and AWS infrastructure, configured
GitHub Actions, tested uploads and documented the deployment and costs.

Computer Engineering - Cloud Computing Project
