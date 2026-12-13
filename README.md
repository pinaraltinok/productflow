# ProductFlow

A multi-cloud project and task management application
designed for Technical Product Owners (TPOs).

## Live Application

https://productflowwebpinar.z1.web.core.windows.net/

## Features

- Task creation, listing, updating and deletion
- Kanban board and task prioritization
- Dashboard and task statistics
- Document upload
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

        F -->|HTTPS| API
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

    subgraph DevOps
        GH[GitHub Repository]
        CI[Continuous Integration]
        CD[Continuous Deployment]
        T[Automated API Tests]
        IAC[Terraform]

        GH --> CI
        CI -->|Success| CD
        CD --> T
    end

    CD -->|OIDC| F
    CD -->|OIDC| API
    IAC --> TF
    IAC -.-> Azure
    IAC -.-> AWS
```

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Python, Azure Functions |
| Database | Azure Cosmos DB |
| Frontend Hosting | Azure Storage |
| Document Storage | Amazon S3 |
| Event Processing | AWS Lambda |
| Monitoring | Amazon CloudWatch |
| Infrastructure as Code | Terraform |
| CI/CD | GitHub Actions |
| Testing | Pytest |

## Repository Structure

```text
productflow/
├── .github/workflows/
│   ├── ci.yml
│   └── deploy.yml
├── backend/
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
| GET | /api/tasks | List tasks |
| POST | /api/tasks | Create a task |
| PATCH | /api/tasks/{id} | Update a task |
| DELETE | /api/tasks/{id} | Delete a task |
| POST | /api/documents | Upload a document |

## Multi-Cloud Integration

Azure Functions provides the REST API and connects
to Azure Cosmos DB for persistent task management.

Uploaded documents are stored in Amazon S3.
Each upload triggers an AWS Lambda function,
which logs document metadata to Amazon CloudWatch.

Azure and AWS resources are provisioned using
Terraform with remote state stored in Azure Storage.

## CI/CD Pipeline

Continuous Integration:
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

Continuous Deployment:
- Azure authentication through GitHub OIDC
- Frontend build and deployment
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

- HTTPS communication
- Private Amazon S3 bucket
- Azure Managed Identity for database access
- Restricted AWS IAM upload permissions
- GitHub OIDC authentication
- Sensitive configuration excluded from Git
- Remote Terraform state management

## Known Limitations

- Tasks are shared across authenticated workspace users.
- Azure Functions uses Key Vault references for long-lived AWS credentials.
- Document listing, downloading and deletion are
  not implemented.
- Uploaded test documents require manual cleanup.
- Automated infrastructure deployment is not
  included in the CD pipeline.

## Author

Pınar Altınok

Computer Engineering - Cloud Computing Project
