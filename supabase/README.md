# The Shop: linking Stripe

The game has the Shop window, but `SHOP_LIVE` in `js/wallet.js` is `false`, so
nothing can be bought. These are the steps that open it. No key or password
belongs in this repo: they are all set as Supabase secrets.

## Before you start

- Use **ordinary Stripe Checkout**, not Managed Payments. Managed Payments does
  not allow virtual currency.
- Ask Stripe support to confirm that Pearls, sold by the people who run the
  game, are allowed on your account. The casino games use game cash that cannot
  be bought with Pearls or money, and cannot be cashed out. Keep it that way.
- `terms.html`, `privacy.html` and `refunds.html` are written. Read them and make
  sure you will do what they promise. They give Discord as the only contact:
  add a support email address before taking money.
- The drone art's licence allows charging for it (confirmed by the owner,
  2026-12-14).
- Run `leaderboard/lock_cloud_saves.sql` first, if you haven't.

## Steps

1. In the Supabase SQL editor, run `supabase/shop.sql`.
2. Install the Supabase CLI, then from this folder:

       supabase login
       supabase link --project-ref <your project ref>
       supabase functions deploy create-checkout
       supabase functions deploy stripe-webhook

3. In Stripe, **in test mode**, add a webhook pointing at
   `https://<your project ref>.supabase.co/functions/v1/stripe-webhook` with
   these events: `checkout.session.completed`,
   `checkout.session.async_payment_succeeded`, `charge.refunded`,
   `charge.dispute.created`.
4. Set the secrets (Supabase dashboard, Edge Functions, Secrets):

   | Name | Value |
   |---|---|
   | `STRIPE_SECRET_KEY` | the test secret key |
   | `STRIPE_WEBHOOK_SECRET` | the signing secret of the webhook above |
   | `SITE_URL` | the game's address, ending in `/` |
   | `SHOP_ENABLED` | `true` |

5. Set `SHOP_LIVE = true` in your local copy only and buy with a test card
   (`4242 4242 4242 4242`). Check that Pearls arrive, a skin can be bought and
   used, and that refunding in Stripe takes the Pearls back.
6. Try the "Sign in with Google to buy" button as a guest and as a
   recovery-code player, and check the save is still there afterwards.
7. Swap in the live key and live webhook secret, then push `SHOP_LIVE = true`.

## Not built yet

Starter Pack, Founder's Pack, Supporter, Remove Ads, Pearl Jar, Tide Pass,
Captain's Club and Frozen Fjord: what they contain does not exist in the game
yet, so they are not listed.

A dispute that is later won does not give the Pearls back on its own.
