// Stripe calls this after a payment, refund or chargeback. It is the only thing
// that hands out bought Pearls. Deployed without a Supabase login check
// (supabase/config.toml): the Stripe signature is the check.
import Stripe from 'npm:stripe@17';
import { createClient } from 'npm:@supabase/supabase-js@2';

Deno.serve(async (req: Request) => {
  const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!);
  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      await req.text(),
      req.headers.get('stripe-signature') ?? '',
      Deno.env.get('STRIPE_WEBHOOK_SECRET')!,
    );
  } catch {
    return new Response('bad signature', { status: 400 });
  }

  // deno-lint-ignore no-explicit-any
  const obj = event.data.object as any;
  let call: [string, Record<string, unknown>] | null = null;

  const paid = event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded';
  if (paid && obj.payment_status === 'paid' && obj.metadata?.user_id && obj.metadata?.sku) {
    call = ['shop_grant_pack', {
      p_user: obj.metadata.user_id,
      p_sku: obj.metadata.sku,
      p_session: obj.id,
      p_intent: obj.payment_intent,
      p_amount: obj.amount_total,
      p_currency: obj.currency,
    }];
  } else if ((event.type === 'charge.refunded' && obj.refunded) || event.type === 'charge.dispute.created') {
    // A partial refund leaves obj.refunded false: handle those by hand
    call = ['shop_reverse_purchase', { p_intent: obj.payment_intent }];
  }

  if (call) {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { error } = await db.rpc(call[0], call[1]);
    // A failure answers 500, so Stripe tries again later
    if (error) {
      console.error(call[0], error.message);
      return new Response('try again', { status: 500 });
    }
  }
  return new Response('ok');
});
