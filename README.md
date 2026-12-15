# SCMS Diamond Store — GitHub Pages

Website files:
- [index.html](./index.html) — customer storefront
- [worker.js](./worker.js) — Cloudflare Worker API proxy (keeps supplier API key private)

## Enable GitHub Pages
1. Open repository Settings → Pages.
2. Under Build and deployment choose Deploy from a branch.
3. Select branch main and folder /(root), then Save.
4. Expected URL: https://scms-owner.github.io/Diamond/

## Configure Cloudflare Worker
1. Create a Worker in Cloudflare and paste the contents of worker.js.
2. Add these Worker Settings → Variables and Secrets:
   - VERTEXBAZAAR_API_KEY — Secret; use a newly rotated VertexBazaar key.
   - ADMIN_PASSWORD — Secret; choose a long unique password.
   - CUSTOMER_MARKUP_BDT — ordinary variable, e.g. 20.
3. Deploy and copy the Worker URL.
4. Edit index.html and replace https://YOUR-CLOUDFLARE-WORKER.workers.dev with your actual Worker URL, then commit.

## Important
- Do not put the supplier key in GitHub or HTML. The previously shared key must be rotated/revoked.
- Customer storefront displays customer prices only; Admin dashboard displays reseller cost and margin.
- The catalogue filters VertexBazaar Top Up products to names/slugs containing BIGO. If none appear, the supplier account's API catalogue may not expose a BIGO product.
- Public customer orders are intentionally not sent to the supplier yet. Supplier order creation deducts the reseller wallet. Add a payment gateway and verify payment server-side before enabling automated customer fulfilment.
- GitHub Pages is static hosting. Cloudflare Worker is required for API secrets.
