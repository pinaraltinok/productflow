resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

resource "aws_iam_role" "plan" {
  name = "productflow-github-plan"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = "repo:pinaraltinok@114340758/productflow@1493889721:environment:terraform-plan"
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "plan" {
  role = aws_iam_role.plan.id
  name = "productflow-plan-read"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:GetBucket*", "s3:GetAccelerateConfiguration", "s3:GetEncryptionConfiguration", "s3:GetLifecycleConfiguration", "s3:GetReplicationConfiguration", "s3:ListBucket"]
        Resource = aws_s3_bucket.documents.arn
      },
      {
        Effect   = "Allow"
        Action   = ["lambda:GetFunction", "lambda:GetFunctionCodeSigningConfig", "lambda:GetPolicy", "lambda:ListTags", "lambda:ListVersionsByFunction"]
        Resource = aws_lambda_function.productflow.arn
      },
      {
        Effect = "Allow"
        Action = ["iam:GetRole", "iam:GetUser", "iam:GetOpenIDConnectProvider", "iam:GetRolePolicy", "iam:GetUserPolicy", "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:ListInstanceProfilesForRole", "iam:ListOpenIDConnectProviderTags"]
        Resource = [
          aws_iam_role.plan.arn, aws_iam_role.lambda.arn,
          aws_iam_user.backend.arn, aws_iam_openid_connect_provider.github.arn
        ]
      }
    ]
  })
}

output "aws_plan_role_arn" {
  value = aws_iam_role.plan.arn
}
