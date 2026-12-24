// Tests never touch a developer's real services, whatever is in their shell or .env file.
process.env.AUTH_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.APP_URL = 'http://localhost:3000';
for (const name of ['DATABASE_URL', 'S3_BUCKET', 'STORAGE_DRIVER', 'STRIPE_SECRET_KEY', 'RESEND_API_KEY', 'SMTP_URL']) {
  delete process.env[name];
}
