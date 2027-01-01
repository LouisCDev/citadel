locals {
  alarms = {
    alb-5xx         = { namespace = "AWS/ApplicationELB", metric = "HTTPCode_Target_5XX_Count", dimensions = { LoadBalancer = aws_lb.main.arn_suffix }, statistic = "Sum", threshold = 10, comparison = "GreaterThanThreshold" }
    unhealthy-hosts = { namespace = "AWS/ApplicationELB", metric = "UnHealthyHostCount", dimensions = { LoadBalancer = aws_lb.main.arn_suffix, TargetGroup = aws_lb_target_group.app.arn_suffix }, statistic = "Maximum", threshold = 0, comparison = "GreaterThanThreshold" }
    database-cpu    = { namespace = "AWS/RDS", metric = "CPUUtilization", dimensions = { DBInstanceIdentifier = var.name }, statistic = "Average", threshold = 80, comparison = "GreaterThanThreshold" }
    database-space  = { namespace = "AWS/RDS", metric = "FreeStorageSpace", dimensions = { DBInstanceIdentifier = var.name }, statistic = "Minimum", threshold = 2147483648, comparison = "LessThanThreshold" }
    dead-letters    = { namespace = "AWS/SQS", metric = "ApproximateNumberOfMessagesVisible", dimensions = { QueueName = "${var.name}-tickets-dead" }, statistic = "Maximum", threshold = 0, comparison = "GreaterThanThreshold" }
  }
}

resource "aws_cloudwatch_metric_alarm" "main" {
  for_each            = local.alarms
  alarm_name          = "${var.name}-${each.key}"
  namespace           = each.value.namespace
  metric_name         = each.value.metric
  dimensions          = each.value.dimensions
  statistic           = each.value.statistic
  threshold           = each.value.threshold
  comparison_operator = each.value.comparison
  period              = 300
  evaluation_periods  = 2
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]
}
