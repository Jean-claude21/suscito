/** Services that let any application be connected by whoever has an account there. */
export interface Known {
  name: string;
  url: string;
  logo: string;
}
const known = (name: string, url: string, logo = name.toLowerCase()): Known => ({
  name,
  url,
  logo: `/logos/${logo}.svg`,
});
export const KNOWN: Known[] = [
  known('Notion', 'https://mcp.notion.com/mcp'),
  known('Airtable', 'https://mcp.airtable.com/mcp'),
  known('Canva', 'https://mcp.canva.com/mcp'),
  known('Linear', 'https://mcp.linear.app/mcp'),
  known('ClickUp', 'https://mcp.clickup.com/mcp'),
  known('Atlassian', 'https://mcp.atlassian.com/v1/mcp'),
  known('Stripe', 'https://mcp.stripe.com/'),
  known('PayPal', 'https://mcp.paypal.com/mcp'),
  known('Wix', 'https://mcp.wix.com/mcp'),
  known('Webflow', 'https://mcp.webflow.com/mcp'),
  known('Sentry', 'https://mcp.sentry.dev/mcp'),
  known('Supabase', 'https://mcp.supabase.com/mcp'),
  known('Zapier', 'https://mcp.zapier.com/api/v1/connect'),
  known('Hugging Face', 'https://huggingface.co/mcp', 'huggingface'),
];
export const logoOf = (host: string) => KNOWN.find((k) => new URL(k.url).hostname === host)?.logo;
