locals {
  vars = {
    name           = var.name
    region         = var.region
    repo_url       = var.repo_url
    repo_ref       = var.repo_ref
    db_host        = aws_db_instance.main.address
    db_secret_arn  = aws_db_instance.main.master_user_secret[0].secret_arn
    queue_url      = aws_sqs_queue.tickets.url
    repository_url = aws_ecr_repository.app.repository_url
    secure_cookies = local.https
    asg_name       = var.name
    topic_arn      = aws_sns_topic.alerts.arn
  }
  user_data = {
    for role, playbook in { app = "app", ops = "ops" } : role => base64encode(templatefile("${path.module}/user_data.sh.tftpl", {
      repo_url = var.repo_url
      repo_ref = var.repo_ref
      playbook = playbook
      vars     = jsonencode(local.vars)
    }))
  }
}

resource "aws_launch_template" "app" {
  name                   = "${var.name}-app"
  image_id               = data.aws_ssm_parameter.ami.value
  instance_type          = var.app_instance_type
  vpc_security_group_ids = [aws_security_group.app.id]
  user_data              = local.user_data.app
  update_default_version = true

  iam_instance_profile {
    name = aws_iam_instance_profile.server["app"].name
  }

  # IMDSv2 only; two hops so containers can reach the instance role
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }

  block_device_mappings {
    device_name = "/dev/xvda"
    ebs {
      volume_size = 16
      volume_type = "gp3"
      encrypted   = true
    }
  }

  tag_specifications {
    resource_type = "instance"
    tags          = { Name = "${var.name}-app", Project = var.name, Role = "app" }
  }
}

resource "aws_autoscaling_group" "app" {
  name                      = var.name
  min_size                  = var.min_instances
  max_size                  = var.max_instances
  vpc_zone_identifier       = aws_subnet.app[*].id
  target_group_arns         = [aws_lb_target_group.app.arn]
  health_check_type         = "ELB"
  health_check_grace_period = 600

  launch_template {
    id      = aws_launch_template.app.id
    version = aws_launch_template.app.latest_version
  }

  # New servers must be healthy before old ones are removed
  instance_refresh {
    strategy = "Rolling"
    preferences {
      min_healthy_percentage = 100
      max_healthy_percentage = 150
      auto_rollback          = true
    }
  }

  depends_on = [aws_nat_gateway.main, aws_route_table_association.app, aws_iam_role_policy.server]
}

resource "aws_autoscaling_policy" "cpu" {
  name                   = "cpu"
  autoscaling_group_name = aws_autoscaling_group.app.name
  policy_type            = "TargetTrackingScaling"
  target_tracking_configuration {
    target_value = 60
    predefined_metric_specification {
      predefined_metric_type = "ASGAverageCPUUtilization"
    }
  }
}

resource "aws_instance" "ops" {
  ami                         = data.aws_ssm_parameter.ami.value
  instance_type               = var.ops_instance_type
  subnet_id                   = aws_subnet.app[0].id
  vpc_security_group_ids      = [aws_security_group.ops.id]
  iam_instance_profile        = aws_iam_instance_profile.server["ops"].name
  user_data_base64            = local.user_data.ops
  user_data_replace_on_change = true

  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }

  root_block_device {
    volume_size = 30
    volume_type = "gp3"
    encrypted   = true
  }

  tags       = { Name = "${var.name}-ops", Role = "ops" }
  depends_on = [aws_nat_gateway.main, aws_route_table_association.app]

  lifecycle {
    ignore_changes = [ami]
  }
}
