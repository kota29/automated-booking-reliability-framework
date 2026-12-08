pipeline {
  agent any

  environment {
    ENV = 'docker'
    CI = 'true'
    BASE_URL = 'http://127.0.0.1:8088'
    API_BASE_URL = 'http://127.0.0.1:8088/index.php/api/v1'
    DB_HOST = '127.0.0.1'
    DB_PORT = '3306'
    DB_NAME = 'easyappointments'
    DB_USER = credentials('ea-db-user')
    DB_PASSWORD = credentials('ea-db-password')
    EA_ADMIN_USERNAME = credentials('ea-admin-username')
    EA_ADMIN_PASSWORD = credentials('ea-admin-password')
    EA_API_TOKEN = credentials('ea-api-token')
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
      }
    }

    stage('Install & Static Analysis') {
      steps {
        sh 'npm ci'
        sh 'npm run typecheck'
        sh 'npm run lint'
        sh 'npm run format:check'
      }
    }

    stage('Start SUT (Docker Compose)') {
      steps {
        sh 'docker compose up -d mysql easyappointments'
        sh '''
          for i in $(seq 1 30); do
            if curl -fsS http://127.0.0.1:8088/ >/dev/null 2>&1; then
              exit 0
            fi
            sleep 2
          done
          exit 1
        '''
      }
    }

    stage('Smoke Suite') {
      steps {
        sh 'npm run test:smoke'
      }
    }

    stage('Full Regression & Concurrency Suite') {
      steps {
        sh 'npm test'
      }
    }

    stage('Cross-Browser Smoke') {
      steps {
        sh 'npm run test:cross-browser'
      }
    }
  }

  post {
    always {
      junit allowEmptyResults: true, testResults: 'test-results/junit-results.xml'
      publishHTML(target: [
        allowMissing: true,
        alwaysLinkToLastBuild: true,
        keepAll: true,
        reportDir: 'playwright-report',
        reportFiles: 'index.html',
        reportName: 'Playwright HTML Report'
      ])
      archiveArtifacts artifacts: 'allure-results/**, test-results/**, logs/**', allowEmptyArchive: true
      sh 'docker compose down -v || true'
    }
  }
}
