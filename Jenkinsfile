// Test, build, publish and roll out. Runs on the operations server, which holds the AWS role.
pipeline {
  agent any
  options {
    disableConcurrentBuilds()
    timeout(time: 30, unit: 'MINUTES')
  }
  environment {
    IMAGE = "${env.REPOSITORY_URL}:${env.GIT_COMMIT}"
  }
  stages {
    stage('Test') {
      steps { sh 'docker build --target test -t citadel:test app' }
    }
    stage('Build') {
      steps { sh 'docker build -t "$IMAGE" app' }
    }
    stage('Publish') {
      steps {
        sh '''
          aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "${REPOSITORY_URL%%/*}"
          # Tags are immutable, so a rebuild of the same commit keeps the first image
          aws ecr describe-images --region "$AWS_REGION" --repository-name "$NAME" --image-ids imageTag="$GIT_COMMIT" >/dev/null 2>&1 || docker push "$IMAGE"
        '''
      }
    }
    stage('Release') {
      steps {
        input message: 'Roll this build out to the servers?'
        sh '''
          aws ssm put-parameter --region "$AWS_REGION" --name "/$NAME/image" --value "$IMAGE" --type String --overwrite
          aws autoscaling start-instance-refresh --region "$AWS_REGION" --auto-scaling-group-name "$ASG_NAME" --preferences '{"MinHealthyPercentage":100,"MaxHealthyPercentage":150,"AutoRollback":false}'
          while :; do
            status=$(aws autoscaling describe-instance-refreshes --region "$AWS_REGION" --auto-scaling-group-name "$ASG_NAME" --query 'InstanceRefreshes[0].Status' --output text)
            echo "refresh: $status"
            case "$status" in
              Successful) break ;;
              Failed|Cancelled|RollbackSuccessful|RollbackFailed) exit 1 ;;
            esac
            sleep 30
          done
        '''
      }
    }
  }
}
