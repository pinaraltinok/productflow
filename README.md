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
- Terraform initialization and validation

Continuous Deployment:
- Azure authentication through GitHub OIDC
- Frontend build and deployment
- Backend remote build and deployment
- API smoke testing
- Automated functional API testing

## Testing

Run the automated API tests:

```bash
python -m pip install pytest requests
python -m pytest tests -v
```

| Test Scenario | Result |
|---|---|
| List tasks | Passed |
| Create task | Passed |
| Update task | Passed |
| Delete task | Passed |
| Upload document | Passed |

## Security

- HTTPS communication
- Private Amazon S3 bucket
- Azure Managed Identity for database access
- Restricted AWS IAM upload permissions
- GitHub OIDC authentication
- Sensitive configuration excluded from Git
- Remote Terraform state management

## Known Limitations

- End-user authentication is not implemented.
- AWS access keys are configured in Azure Functions.
- Document listing, downloading and deletion are
  not implemented.
- Uploaded test documents require manual cleanup.
- Automated infrastructure deployment is not
  included in the CD pipeline.

## Author

Pınar Altınok

Computer Engineering - Cloud Computing Project