const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://tony-chat-nine.vercel.app").replace(/\/+$/, "");

export default function JsonLd() {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "TonyChat",
          url: SITE_URL,
          description:
            "Open-source, zero-database, bring-your-own-key AI agent workspace with live interactive HTML/SVG artifact previews.",
          applicationCategory: "DeveloperApplication",
          operatingSystem: "All",
          offers: {
            "@type": "Offer",
            price: "0",
            priceCurrency: "USD",
          },
          license: "https://opensource.org/licenses/MIT",
        }),
      }}
    />
  );
}
