pipeline {
    agent any

    triggers {
        pollSCM('* * * * *')
    }

    environment {
        IMAGE_NAME = 'assignment-submission-portal'
    }

    stages {
        stage('Verify Docker') {
            steps {
                bat 'docker version'
                bat 'docker compose version'
            }
        }

        stage('Build') {
            steps {
                script {
                    env.COMMIT_SHA = env.GIT_COMMIT ?: bat(script: '@git rev-parse HEAD', returnStdout: true).trim()
                    env.SHORT_SHA = env.COMMIT_SHA.take(7)
                }
                bat 'docker build -t %IMAGE_NAME%:%BUILD_NUMBER% -t %IMAGE_NAME%:%SHORT_SHA% -t %IMAGE_NAME%:latest .'
            }
        }

        stage('Test with Docker') {
            steps {
                script {
                    def containerName = "portal-test-docker-${env.BUILD_NUMBER}"
                    try {
                        bat """
                            if not exist test-reports mkdir test-reports
                            docker rm -f ${containerName} >nul 2>&1 || ver>nul
                            docker run --name ${containerName} -e JEST_JUNIT_OUTPUT_DIR=/tmp/reports -e JEST_JUNIT_OUTPUT_NAME=junit-docker.xml %IMAGE_NAME%:%BUILD_NUMBER% npm test -- --ci --reporters=default --reporters=jest-junit
                        """
                    } finally {
                        bat """
                            docker cp ${containerName}:/tmp/reports/junit-docker.xml test-reports\\junit-docker.xml >nul 2>&1 || ver>nul
                            docker rm -f ${containerName} >nul 2>&1 || ver>nul
                        """
                    }
                }
            }
        }

        stage('Test with Compose') {
            steps {
                script {
                    def containerName = "portal-test-compose-${env.BUILD_NUMBER}"
                    try {
                        bat """
                            if not exist test-reports mkdir test-reports
                            docker rm -f ${containerName} >nul 2>&1 || ver>nul
                            set PORTAL_IMAGE=%IMAGE_NAME%:%BUILD_NUMBER%
                            docker compose run --no-deps --name ${containerName} -e JEST_JUNIT_OUTPUT_DIR=/tmp/reports -e JEST_JUNIT_OUTPUT_NAME=junit-compose.xml test npm test -- --ci --reporters=default --reporters=jest-junit
                        """
                    } finally {
                        bat """
                            docker cp ${containerName}:/tmp/reports/junit-compose.xml test-reports\\junit-compose.xml >nul 2>&1 || ver>nul
                            docker rm -f ${containerName} >nul 2>&1 || ver>nul
                        """
                    }
                }
            }
        }

        stage('Push to Docker Hub') {
            steps {
                withCredentials([usernamePassword(
                    credentialsId: 'dockerhub-creds',
                    usernameVariable: 'DOCKERHUB_USER',
                    passwordVariable: 'DOCKERHUB_PASS'
                )]) {
                    script {
                        def dockerConfigDir = "${env.WORKSPACE}\\.docker-auth"
                        try {
                            withEnv(["DOCKER_CONFIG=${dockerConfigDir}"]) {
                                bat '''
                                    @echo off
                                    if not exist "%DOCKER_CONFIG%" mkdir "%DOCKER_CONFIG%"
                                    echo {}> "%DOCKER_CONFIG%\\config.json"
                                    powershell -NoProfile -Command "$env:DOCKERHUB_PASS | docker login -u $env:DOCKERHUB_USER --password-stdin; exit $LASTEXITCODE"
                                    if errorlevel 1 exit /b %errorlevel%
                                    docker tag %IMAGE_NAME%:%BUILD_NUMBER% %DOCKERHUB_USER%/%IMAGE_NAME%:%COMMIT_SHA%
                                    if errorlevel 1 exit /b %errorlevel%
                                    docker tag %IMAGE_NAME%:%BUILD_NUMBER% %DOCKERHUB_USER%/%IMAGE_NAME%:latest
                                    if errorlevel 1 exit /b %errorlevel%
                                    docker push %DOCKERHUB_USER%/%IMAGE_NAME%:%COMMIT_SHA%
                                    if errorlevel 1 exit /b %errorlevel%
                                    docker push %DOCKERHUB_USER%/%IMAGE_NAME%:latest
                                    if errorlevel 1 exit /b %errorlevel%
                                    echo Published image: https://hub.docker.com/r/%DOCKERHUB_USER%/%IMAGE_NAME% ^(tag: %COMMIT_SHA%^)
                                '''
                            }
                        } finally {
                            withEnv(["DOCKER_CONFIG=${dockerConfigDir}"]) {
                                bat '''
                                    @echo off
                                    docker logout >nul 2>&1 || ver>nul
                                    if exist "%DOCKER_CONFIG%" rmdir /s /q "%DOCKER_CONFIG%" >nul 2>&1 || ver>nul
                                '''
                            }
                        }
                    }
                }
            }
        }

        stage('Deploy') {
            steps {
                bat '''
                    set PORTAL_IMAGE=%IMAGE_NAME%:%BUILD_NUMBER%
                    docker compose up -d --no-build
                '''
            }
        }

        stage('Verify Health') {
            steps {
                bat '''
                    node -e "const { execFileSync } = require('child_process'); (async () => { for (let i = 0; i < 30; i++) { const status = execFileSync('docker', ['inspect', '--format', '{{.State.Health.Status}}', 'assignment-portal'], { encoding: 'utf8' }).trim(); console.log('Container health:', status); if (status === 'healthy') { const res = await fetch('http://127.0.0.1:3000/health'); const body = await res.text(); console.log('HTTP /health:', res.status, body); if (!res.ok) process.exit(1); const api = await fetch('http://127.0.0.1:3000/api/submissions'); console.log('HTTP /api/submissions:', api.status); if (!api.ok) process.exit(1); process.exit(0); } if (status === 'unhealthy') { console.error('Container reported unhealthy'); process.exit(1); } await new Promise((r) => setTimeout(r, 2000)); } console.error('Timed out waiting for healthy portal'); process.exit(1); })().catch((err) => { console.error(err); process.exit(1); });"
                '''
            }
        }
    }

    post {
        always {
            bat '''
                docker rm -f portal-test-docker-%BUILD_NUMBER% >nul 2>&1 || ver>nul
                docker rm -f portal-test-compose-%BUILD_NUMBER% >nul 2>&1 || ver>nul
            '''
            junit allowEmptyResults: true, testResults: 'test-reports/*.xml'
        }
    }
}
