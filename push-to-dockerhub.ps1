# Push pet-nado images to Docker Hub
# This script will push your frontend and backend images to Docker Hub

param(
    [Parameter(Mandatory=$false)]
    [string]$DockerHubUsername = "fluri"
)

Write-Host "📦 Pushing images to Docker Hub..."
Write-Host "Username: $DockerHubUsername"
Write-Host ""

# Push frontend image
Write-Host "🚀 Pushing frontend image..."
docker push "$DockerHubUsername/pet-nado-frontend:latest"
if ($LASTEXITCODE -eq 0) {
    Write-Host "✅ Frontend image pushed successfully!"
} else {
    Write-Host "❌ Failed to push frontend image. Make sure you're logged into Docker Hub with: docker login"
    exit 1
}

Write-Host ""

# Push backend image
Write-Host "🚀 Pushing backend image..."
docker push "$DockerHubUsername/pet-nado-backend:latest"
if ($LASTEXITCODE -eq 0) {
    Write-Host "✅ Backend image pushed successfully!"
} else {
    Write-Host "❌ Failed to push backend image"
    exit 1
}

Write-Host ""
Write-Host "✨ All images pushed to Docker Hub!"
Write-Host ""
Write-Host "Your images are now available at:"
Write-Host "- https://hub.docker.com/r/$DockerHubUsername/pet-nado-frontend"
Write-Host "- https://hub.docker.com/r/$DockerHubUsername/pet-nado-backend"
