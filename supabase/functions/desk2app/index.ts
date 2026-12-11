import { Desk2App, verifyWebhook } from 'npm:@desk2app/sdk@^1.0.1';

// Secrets: `supabase secrets set DESK2APP_API_KEY=... DESK2APP_WEBHOOK_SECRET=...`
const d2a = new Desk2App({
  apiKey: Deno.env.get('DESK2APP_API_KEY')!,
  baseUrl: Deno.env.get('DESK2APP_API_URL'), // optional, leave unset in production
});

// Replace with your own auth (for example supabase.auth.getUser() with the caller's JWT).
const currentUser = (_req: Request) => ({ id: 'demo-user', name: 'Demo user' });

Deno.serve(async (req) => {
  const path = new URL(req.url).pathname; // e.g. /desk2app/pair
  if (req.method !== 'POST') return new Response('Not found', { status: 404 });

  if (path.endsWith('/pair')) {
    const user = currentUser(req);
    const link = await d2a.pairing.create({ userId: user.id, displayName: user.name });
    return Response.json(link); // { url, code, expiresAt }
  }

  if (path.endsWith('/orders')) {
    const order = await req.json(); // or trigger this from a database webhook
    await d2a.notifications.send({
      userId: order.ownerId,
      title: `New order #${order.id}`,
      body: `€${order.total} from ${order.customer}`,
      deepLink: `/orders/${order.id}`,
      dedupeKey: `order-${order.id}`,
    });
    return Response.json({ ok: true });
  }

  const quote = path.match(/\/quotes\/([^/]+)\/send$/);
  if (quote) {
    const approval = await d2a.approvals.request({
      userId: currentUser(req).id,
      title: `Send quote ${quote[1]}?`,
      body: '€1,250 excl. VAT to Acme BV',
      deepLink: `/quotes/${quote[1]}`,
    });
    return Response.json({ approvalId: approval.id }); // save it in your quotes table
  }

  if (path.endsWith('/webhook')) {
    const raw = await req.text(); // the raw body, not req.json()
    try {
      const event = await verifyWebhook(raw, req.headers.get('desk2app-signature'), Deno.env.get('DESK2APP_WEBHOOK_SECRET')!);
      if (event.type === 'approval.decided' && event.data.decision === 'approve') {
        console.log('approved', event.data.approvalId); // send the quote
      }
      return new Response('ok');
    } catch {
      return new Response('Invalid signature', { status: 400 });
    }
  }

  return new Response('Not found', { status: 404 });
});
