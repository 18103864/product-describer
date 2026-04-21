// product-describer.ts
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

interface ProductCopy {
  headline: string;        // max 60 chars
  description: string;     // max 160 chars  
  bulletPoints: string[];  // exactly 3 bullets
  tag: "thermal" | "night-vision" | "optics" | "accessory";
}

async function generateProductCopy(
  productName: string,
  specs: string
): Promise<ProductCopy> {
  
  const response = await client.messages.create({
    model: "claude-opus-4-5",
    max_tokens: 100,
    messages: [
      {
        role: "user",
        content: `Generate marketing copy for: ${productName}. Specs: ${specs}. 
                  Return as JSON with headline, description, bulletPoints array, and tag.`
      }
    ]
  });

  const text = response.content[0].text;
  return JSON.parse(text);
}

async function processBatch(products: Array<{name: string, specs: string}>) {
  const results = [];
  
  for (const product of products) {
    const copy = await generateProductCopy(product.name, product.specs);
    results.push(copy);
  }
  
  return results;
}

processBatch([
  { name: "HIKMICRO Falcon FQ35", specs: "35mm lens, 384x288 sensor, 50Hz, WiFi" },
  { name: "Pulsar Axion 2 XQ35 LRF", specs: "35mm, 320x240, laser rangefinder, 1800m range" },
  { name: "ThermTec Cyclops 335P", specs: "35mm, 384x288, 50Hz, OLED display, app control" },
]).then(console.log).catch(console.error);