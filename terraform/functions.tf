resource "aws_sns_topic" "alerts" {
  name = "${var.name}-alerts"
}

resource "aws_sns_topic_subscription" "email" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

resource "aws_sqs_queue" "dead" {
  name                      = "${var.name}-tickets-dead"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
}

resource "aws_sqs_queue" "tickets" {
  name                       = "${var.name}-tickets"
  visibility_timeout_seconds = 60
  sqs_managed_sse_enabled    = true
  redrive_policy             = jsonencode({ deadLetterTargetArn = aws_sqs_queue.dead.arn, maxReceiveCount = 5 })
}

locals {
  functions = {
    notify = {
      environment = { TOPIC_ARN = aws_sns_topic.alerts.arn }
      statements = [
        { Effect = "Allow", Action = "sns:Publish", Resource = aws_sns_topic.alerts.arn },
        { Effect = "Allow", Action = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"], Resource = aws_sqs_queue.tickets.arn },
      ]
    }
    backup-check = {
      environment = { TOPIC_ARN = aws_sns_topic.alerts.arn, DB_ID = var.name }
      statements = [
        { Effect = "Allow", Action = "sns:Publish", Resource = aws_sns_topic.alerts.arn },
        { Effect = "Allow", Action = "rds:DescribeDBSnapshots", Resource = "*" },
      ]
    }
  }
}

data "archive_file" "functions" {
  type        = "zip"
  source_dir  = "${path.module}/../functions"
  output_path = "${path.module}/../.build/functions.zip"
  excludes    = ["node_modules", "package.json", "package-lock.json", "functions.test.mjs"]
}

resource "aws_cloudwatch_log_group" "functions" {
  for_each          = local.functions
  name              = "/aws/lambda/${var.name}-${each.key}"
  retention_in_days = 14
}

resource "aws_iam_role" "functions" {
  for_each           = local.functions
  name               = "${var.name}-${each.key}"
  assume_role_policy = data.aws_iam_policy_document.assume["lambda.amazonaws.com"].json
}

resource "aws_iam_role_policy" "functions" {
  for_each = local.functions
  name     = "work"
  role     = aws_iam_role.functions[each.key].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat(each.value.statements, [
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.functions[each.key].arn}:*" },
    ])
  })
}

resource "aws_lambda_function" "functions" {
  for_each         = local.functions
  function_name    = "${var.name}-${each.key}"
  role             = aws_iam_role.functions[each.key].arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "${each.key}.handler"
  timeout          = 30
  filename         = data.archive_file.functions.output_path
  source_code_hash = data.archive_file.functions.output_base64sha256
  environment {
    variables = each.value.environment
  }
  depends_on = [aws_cloudwatch_log_group.functions, aws_iam_role_policy.functions]
}

resource "aws_lambda_event_source_mapping" "tickets" {
  event_source_arn        = aws_sqs_queue.tickets.arn
  function_name           = aws_lambda_function.functions["notify"].arn
  batch_size              = 10
  function_response_types = ["ReportBatchItemFailures"]
}

resource "aws_iam_role" "scheduler" {
  name               = "${var.name}-scheduler"
  assume_role_policy = data.aws_iam_policy_document.assume["scheduler.amazonaws.com"].json
}

resource "aws_iam_role_policy" "scheduler" {
  name = "invoke"
  role = aws_iam_role.scheduler.id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "lambda:InvokeFunction", Resource = aws_lambda_function.functions["backup-check"].arn }]
  })
}

resource "aws_scheduler_schedule" "backup_check" {
  name                = "${var.name}-backup-check"
  schedule_expression = "cron(0 9 * * ? *)"
  flexible_time_window { mode = "OFF" }
  target {
    arn      = aws_lambda_function.functions["backup-check"].arn
    role_arn = aws_iam_role.scheduler.arn
  }
}
