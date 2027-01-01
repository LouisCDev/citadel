# Deploying Citadel into an AWS account

**This creates resources billed by the hour (about $140 a month).** Set an AWS Budget first and destroy it when finished.

## Tools

Git, Terraform 1.10+, AWS CLI v2 and the [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html). Docker is not needed on your computer.

## 1. Check the account

```sh
aws configure        # or aws sso login
aws sts get-caller-identity
git clone https://github.com/LouisCDev/citadel && cd citadel
```

Confirm the account number is the one you mean to use.

## 2. Create the state bucket (once)

```sh
terraform -chdir=bootstrap init
terraform -chdir=bootstrap apply
BUCKET=$(terraform -chdir=bootstrap output -raw state_bucket)
```

## 3. Deploy

```sh
cp terraform/terraform.tfvars.example terraform/terraform.tfvars   # set alert_email
terraform -chdir=terraform init -backend-config="bucket=$BUCKET" -backend-config="key=citadel.tfstate" -backend-config="region=us-east-2"
terraform -chdir=terraform apply -var "repo_ref=$(git rev-parse HEAD)"
```

Confirm the subscription email from AWS. Servers then take about 10 minutes to configure themselves.

```sh
terraform -chdir=terraform output url
aws ssm get-parameter --name /citadel/admin-password --with-decryption --query Parameter.Value --output text
```

Sign in as `admin`.

## 4. Jenkins and Grafana

Neither is exposed to the internet. Open a tunnel, one per terminal:

```sh
ID=$(terraform -chdir=terraform output -raw ops_instance_id)
aws ssm start-session --target $ID --document-name AWS-StartPortForwardingSession --parameters portNumber=8081,localPortNumber=8081   # Jenkins
aws ssm start-session --target $ID --document-name AWS-StartPortForwardingSession --parameters portNumber=3000,localPortNumber=3000   # Grafana
```

Passwords are in `/citadel/jenkins-password` and `/citadel/grafana-password`. In Jenkins, run the `citadel` job and approve the Release step to roll out a build.

## If something does not come up

```sh
aws ssm start-session --target <instance-id>
sudo tail -100 /var/log/cloud-init-output.log
sudo journalctl -u citadel-app -n 50
```

The first boot on AWS (Amazon Linux package names, instance roles, RDS TLS) has not been exercised, so check this log first.

## 5. Destroy

```sh
terraform -chdir=terraform destroy
```

Set `protect_data = false` (the default) or the database and load balancer will refuse deletion. The state bucket is left behind; empty and delete it in the S3 console if you are finished for good.
