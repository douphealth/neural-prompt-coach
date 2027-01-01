import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2025-08-27.basil",
    });

    // After paying, the buyer goes back to PromptGrade only. The Origin header is chosen by the
    // caller, so an unknown one must not become the address a real Stripe page returns to.
    const asked = req.headers.get("origin") || "";
    const known = asked === "https://neural-prompt-coach.pages.dev" ||
      /^https:\/\/[a-z0-9-]+\.(?:gearup-flow-master|neural-prompt-coach)\.pages\.dev$/.test(asked);
    const origin = known ? asked : "https://promptgrade.efficientgptprompts.com";

    // Guest checkout - no auth required
    const session = await stripe.checkout.sessions.create({
      line_items: [
        {
          price: "price_1THnf7GCqwm95OGXXgpeoKIc",
          quantity: 1,
        },
      ],
      mode: "payment",
      success_url: `${origin}/payment-success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?canceled=true`,
    });

    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
