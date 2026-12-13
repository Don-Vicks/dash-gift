// Digital Asset Links for the Seeker app (mobile/). Wallets fetch /.well-known/assetlinks.json (rewritten here)
// to check that app.dashgift.seeker really belongs to dashgift.vercel.app. Solana Mobile's verifier needs the
// content type to be exactly "application/json", which a static file on Vercel does not give.
const statements = [
  {
    relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'],
    target: {
      namespace: 'android_app',
      package_name: 'app.dashgift.seeker',
      sha256_cert_fingerprints: ['FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C'],
    },
  },
];

export function GET() {
  return new Response(JSON.stringify(statements), {
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' },
  });
}
