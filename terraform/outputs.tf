output "url" {
  value = "${local.https ? "https" : "http"}://${aws_lb.main.dns_name}"
}

output "ops_instance_id" {
  value = aws_instance.ops.id
}

output "admin_password_parameter" {
  value = "/${var.name}/admin-password"
}
