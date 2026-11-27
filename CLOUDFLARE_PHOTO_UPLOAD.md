# Cloudflare photo upload setup

The photo album stores uploaded images in a private Cloudflare R2 bucket. Images are served publicly by the Pages Functions API; uploads require the owner key.

1. In the Cloudflare dashboard, create an R2 bucket named `gooreum-photos`.
2. Open the `gooreum` Pages project and add an R2 binding under **Settings → Functions**:
   - Variable name: `GOOREUM_PHOTOS`
   - Bucket: `gooreum-photos`
3. Under **Settings → Variables and Secrets**, add a Production secret named `UPLOAD_TOKEN`. Use a random value of at least 32 characters and do not commit it to GitHub.
4. Redeploy the Production branch after adding the binding and secret.
5. Enter the same `UPLOAD_TOKEN` in the album's **관리자 업로드 키** field when uploading.

The API accepts JPEG, PNG, WebP, and GIF files up to 10 MB each. Uploaded images are visible to all site visitors. Keep the R2 bucket private; the Pages Functions API serves the images.
