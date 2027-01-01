data "aws_iam_policy_document" "assume" {
  for_each = toset(["ec2.amazonaws.com", "lambda.amazonaws.com", "scheduler.amazonaws.com", "vpc-flow-logs.amazonaws.com"])
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = [each.key]
    }
  }
}

resource "aws_iam_role" "server" {
  for_each           = toset(["app", "ops"])
  name               = "${var.name}-${each.key}"
  assume_role_policy = data.aws_iam_policy_document.assume["ec2.amazonaws.com"].json
}

resource "aws_iam_role_policy_attachment" "ssm" {
  for_each   = aws_iam_role.server
  role       = each.value.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_instance_profile" "server" {
  for_each = aws_iam_role.server
  name     = each.value.name
  role     = each.value.name
}

locals {
  parameter = "${local.arn}:ssm:${local.here}:parameter/${var.name}"
  server_statements = {
    app = [
      { Effect = "Allow", Action = "ssm:GetParameter", Resource = [for p in ["session-key", "admin-password", "image"] : "${local.parameter}/${p}"] },
      { Effect = "Allow", Action = "secretsmanager:GetSecretValue", Resource = aws_db_instance.main.master_user_secret[0].secret_arn },
      { Effect = "Allow", Action = "ecr:GetAuthorizationToken", Resource = "*" },
      { Effect = "Allow", Action = ["ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"], Resource = aws_ecr_repository.app.arn },
      { Effect = "Allow", Action = "sqs:SendMessage", Resource = aws_sqs_queue.tickets.arn },
    ]
    ops = [
      { Effect = "Allow", Action = "ssm:GetParameter", Resource = [for p in ["jenkins-password", "grafana-password", "image"] : "${local.parameter}/${p}"] },
      { Effect = "Allow", Action = "ssm:PutParameter", Resource = "${local.parameter}/image" },
      { Effect = "Allow", Action = "ecr:GetAuthorizationToken", Resource = "*" },
      { Effect = "Allow", Action = ["ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:InitiateLayerUpload", "ecr:UploadLayerPart", "ecr:CompleteLayerUpload", "ecr:PutImage", "ecr:DescribeImages"], Resource = aws_ecr_repository.app.arn },
      { Effect = "Allow", Action = ["ec2:DescribeInstances", "ec2:DescribeAvailabilityZones", "autoscaling:DescribeInstanceRefreshes", "autoscaling:DescribeAutoScalingGroups"], Resource = "*" },
      { Effect = "Allow", Action = "autoscaling:StartInstanceRefresh", Resource = "${local.arn}:autoscaling:${local.here}:autoScalingGroup:*:autoScalingGroupName/${var.name}" },
      { Effect = "Allow", Action = "sns:Publish", Resource = aws_sns_topic.alerts.arn },
    ]
  }
}

resource "aws_iam_role_policy" "server" {
  for_each = local.server_statements
  name     = "work"
  role     = aws_iam_role.server[each.key].id
  policy   = jsonencode({ Version = "2012-10-17", Statement = each.value })
}
