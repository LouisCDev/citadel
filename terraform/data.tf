resource "aws_db_subnet_group" "main" {
  name       = var.name
  subnet_ids = aws_subnet.data[*].id
}

resource "aws_db_instance" "main" {
  identifier                      = var.name
  engine                          = "postgres"
  engine_version                  = "17"
  instance_class                  = "db.t4g.micro"
  allocated_storage               = 20
  storage_type                    = "gp3"
  storage_encrypted               = true
  db_name                         = "citadel"
  username                        = "citadel"
  manage_master_user_password     = true
  db_subnet_group_name            = aws_db_subnet_group.main.name
  vpc_security_group_ids          = [aws_security_group.db.id]
  publicly_accessible             = false
  multi_az                        = var.db_multi_az
  backup_retention_period         = 7
  enabled_cloudwatch_logs_exports = ["postgresql"]
  deletion_protection             = var.protect_data
  skip_final_snapshot             = !var.protect_data
  final_snapshot_identifier       = var.protect_data ? "${var.name}-final" : null
}

resource "random_password" "session_key" {
  length  = 48
  special = false
}

resource "random_password" "admin" {
  for_each = toset(["app", "jenkins", "grafana"])
  length   = 20
  special  = false
}

resource "aws_ssm_parameter" "secret" {
  for_each = {
    session-key      = random_password.session_key.result
    admin-password   = random_password.admin["app"].result
    jenkins-password = random_password.admin["jenkins"].result
    grafana-password = random_password.admin["grafana"].result
  }
  name  = "/${var.name}/${each.key}"
  type  = "SecureString"
  value = each.value
}

# "source" means build from the repository; Jenkins replaces it with an image reference
resource "aws_ssm_parameter" "image" {
  name  = "/${var.name}/image"
  type  = "String"
  value = "source"
  lifecycle { ignore_changes = [value] }
}

resource "aws_ecr_repository" "app" {
  name                 = var.name
  image_tag_mutability = "IMMUTABLE"
  force_delete         = !var.protect_data
  image_scanning_configuration { scan_on_push = true }
}

resource "aws_ecr_lifecycle_policy" "app" {
  repository = aws_ecr_repository.app.name
  policy     = jsonencode({ rules = [{ rulePriority = 1, description = "Keep the last 10", selection = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = 10 }, action = { type = "expire" } }] })
}
