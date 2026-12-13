# ProductFlow demo · 9 minutes 30 seconds

Use the interface shown in the [dashboard preview](preview/dashboard.png) after
deployment. The preview uses sample data. Record the live application with your
own Microsoft session. Italic lines are screen directions. Read the paragraphs
aloud and allow time for each action.

Before recording, prepare a small text file named `release-checklist.txt`.
Open the README diagram, the app, S3, CloudWatch, GA4 Realtime, Terraform,
the two workflow runs and Key Vault in separate tabs. Hide notifications,
email addresses and account identifiers. Pause capture for passwords and MFA.
Keep state files, raw access tokens, secret values and browser storage off screen.

## 0:00–0:55 · The architecture

*Start with the README diagram. Trace the task path and the upload path.*

Hi, I’m Pınar Altınok. I built ProductFlow for a product owner preparing a
release. Today I’ll track a testing task and upload the checklist that goes
with the release.

Azure Storage hosts my React frontend. Azure Functions handles the API,
and Cosmos DB stores the tasks. Documents take a different path. The same
API writes to a private Amazon S3 bucket. S3 then triggers an AWS Lambda
function. I’ll show you how to follow a single file across both clouds.

## 0:55–1:40 · Sign in

*Show the Microsoft sign-in button, sign in and return to the dashboard.*

I’m signing in with Microsoft Entra ID. The browser uses MSAL to request
an access token for the ProductFlow API. Azure’s built-in authentication
validates the token before the request reaches Python. The API also checks
for the delegated access_as_user permission. The team shares this board,
so everyone with access sees the same work.

## 1:40–2:55 · Save a task and prove persistence

*In Projects, create “Mobile release”, choose View tasks and create
“Verify checkout on mobile” with High priority. Open Backlog, move
it to In Progress, open Kanban Board and reload the page.*

Here’s a task I want the team to handle before release. I’m setting its
priority to High. The backlog shows work that hasn’t started, with the
highest priority tasks first. When I change its status, the API updates
the stored document in Cosmos DB.

I’ll refresh the page. The board fetches the tasks again, and the task
is still in In Progress. Now I’ll move it to Done. Notice how the number
of completed tasks and the completion percentage change together.

## 2:55–4:05 · Follow the upload

*Open the task's paperclip, upload the file with the task selected and show
the new row in Documents. Show the newest object under documents/
in S3, then find its unique key in the latest /aws/lambda/productflow-lambda
log stream in eu-north-1.*

The upload confirmation tells me the Azure API saved the document to S3.
To verify the next step, I’ll look at the object key. It includes a unique
identifier, so two files with the same name can be distinguished.

Here is that same key in CloudWatch, together with the file size. The
object creation event triggered Lambda. The browser never had to call
Lambda or wait for it to finish. This function records metadata, and the
document stays in the private bucket.

## 4:05–4:45 · Analytics

*Show ProductFlow Web in GA4 Realtime. Locate task_created or document_uploaded
in the event count card. If delayed, revisit it after the workflow segment.*

I track completed actions in Google Analytics 4. Here is the custom event
for a successful action. The frontend sends the event after the API
responds successfully. I don’t include task titles, file names or access
tokens in the custom event parameters.

## 4:45–6:05 · Infrastructure

*Show the three backend.tf files, the Azure Function App identity and
auth_settings_v2, then aws_s3_bucket_notification and aws_lambda_permission.*

I split the Terraform configuration into bootstrap, Azure and AWS.
Bootstrap creates the private state storage. Each stack has its own
state file in that container. This lets me review changes to each part
of the system separately.

On Azure, this block requires authentication and limits access to the
registered frontend. On AWS, this notification listens for new objects,
and this permission lets the bucket invoke the function. My README also
lists manual setup such as the Entra registrations and GA4 property.

## 6:05–7:25 · Pull request and deployment

*Open the [PR #3 checks](https://github.com/pinaraltinok/productflow/actions/runs/49118106825).
Expand a plan summary. Then show the [deployment after merge](https://github.com/pinaraltinok/productflow/actions/runs/49118521712).
Show the current upload command separately. PR #3 predates the change to login mode.*

This pull request ran the frontend checks, Python authorization tests
and Terraform validation. I reviewed the commit before allowing the
protected environment to run the three plans. With OpenID Connect, GitHub
issues a signed token for the job. The cloud checks that the job matches
its trust rules and grants temporary access. The Azure plans compare against
remote state without refreshing live settings. AWS refreshes its resources.

A green check tells me the command succeeded. I still inspect the proposed
changes. The workflow doesn’t apply them. After the merge, the main checks
passed and the deployment workflow published the frontend and API.
It also verified that anonymous requests and invalid tokens receive HTTP 401.

## 7:25–8:30 · Secrets

*Show only Key Vault secret names and reference status indicators.
Point to the S3 upload policy in infra/aws/main.tf.*

The Function App has a managed identity. It uses that identity to access
Cosmos DB and resolve Key Vault references. Five settings use four secrets
because two settings share one storage connection.

The AWS identity can list the documents prefix and read and write files
there. It has no delete permission. One improvement would be
to replace this long-lived credential with temporary credentials.

## 8:30–9:30 · Cost and next steps

*Show the two dated cost screenshots in the README. End on the dashboard.*

For the period shown here, Azure reported less than one US cent across
the two resource groups. AWS Cost Explorer displayed zero dollars.
Both accounts have five-dollar monthly budget alerts. They notify me
about spending but don’t stop resources automatically.

The low usage, Cosmos DB free tier and on-demand functions kept the demo
inexpensive. For a larger rollout, I’d add separate workspaces with
membership checks and a document retention policy. After saving the demo
and its evidence, I’ll review the Terraform cleanup plans. Thank you.
