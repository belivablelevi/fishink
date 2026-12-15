// Starts a Stripe Checkout for one Pearl pack and returns its address.
// Refuses unless the SHOP_ENABLED secret is "true".
// The price comes from the database, never from the game.
import Stripe from 'npm:stripe@17';
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'post_only' });
  if (Deno.env.get('SHOP_ENABLED') !== 'true') return reply(503, { error: 'shop_closed' });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  const { data: auth } = await db.auth.getUser(token);
  const user = auth?.user;
  if (!user) return reply(401, { error: 'sign_in_first' });

  const { sku } = await req.json().catch(() => ({}));
  const { data: pack } = await db.from('shop_catalog')
    .select('sku,name,price_cents')
    .eq('sku', String(sku)).eq('kind', 'pack').eq('active', true)
    .maybeSingle();
  if (!pack) return reply(400, { error: 'not_for_sale' });

  const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!);
  const back = new URL('purchase.html', Deno.env.get('SITE_URL')!).href;
  const metadata = { user_id: user.id, sku: pack.sku };
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [{
      quantity: 1,
      price_data: { currency: 'usd', unit_amount: pack.price_cents, product_data: { name: pack.name } },
    }],
    client_reference_id: user.id,
    metadata,
    payment_intent_data: { metadata },
    success_url: back + '?ok=1',
    cancel_url: back,
  });
  return reply(200, { url: session.url });
});
