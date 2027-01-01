variable "name" {
  type    = string
  default = "citadel"
}

variable "region" {
  type    = string
  default = "us-east-2"
}

variable "alert_email" {
  description = "Receives alarms and critical tickets"
  type        = string
}

variable "repo_url" {
  description = "Repository the servers pull their Ansible configuration from"
  type        = string
  default     = "https://github.com/LouisCDev/citadel.git"
}

variable "repo_ref" {
  description = "Commit or branch to configure servers from. Pin a commit for anything that matters."
  type        = string
  default     = "main"
}

variable "app_instance_type" {
  type    = string
  default = "t4g.small"
}

variable "ops_instance_type" {
  type    = string
  default = "t4g.medium"
}

variable "min_instances" {
  type    = number
  default = 2
}

variable "max_instances" {
  type    = number
  default = 4
}

variable "db_multi_az" {
  type    = bool
  default = false
}

variable "protect_data" {
  description = "Keep the database safe from deletion. Turn on for anything real."
  type        = bool
  default     = false
}

variable "certificate_arn" {
  description = "ACM certificate. Without one the load balancer serves plain HTTP."
  type        = string
  default     = ""
}
