import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
  maxRetries: 3,
});

const ProductCopySchema = z.object({
  headline: z.string().max(60),
  description: z.string().max(160),
  bulletPoints: z.array(z.string()).length(3),
  tag: z.enum(["thermal", "night-vision", "optics", "accessory"]),
});

type ProductCopy = z.infer<typeof ProductCopySchema>;

const SYSTEM_PROMPT = `You are a marketing copywriter for a specialist retailer of thermal imaging, night vision, and precision optics equipment (hunting, wildlife observation, security, outdoor professionals).

Turn product specs into crisp, benefit-led marketing copy. Always respond by calling the emit_product_copy tool.

Style:
- Lead with the benefit, not the spec. "Spot game at 1800m in full darkness" beats "1800m laser rangefinder".
- Confident and specific. Avoid filler like "cutting-edge", "state-of-the-art", "revolutionary".
- No emoji, no exclamation marks, no ALL CAPS.
- Don't invent features that aren't in the specs.

Hard limits (these are enforced programmatically — exceeding them will reject your output):
- headline: max 60 characters — aim for 50 to leave headroom
- description: max 160 characters — aim for 140 to leave headroom
- bulletPoints: exactly 3 items, each roughly 3-8 words
- tag: exactly one of "thermal", "night-vision", "optics", "accessory"

Count characters carefully. It is better to be short than to exceed the limit.

Tag guidance: a device that combines categories (e.g. thermal with a built-in rangefinder) should be tagged by its primary function.`;

const TOOL = {
  name: "emit_product_copy",
  description: "Emit the marketing copy for the product.",
  input_schema: {
    type: "object" as const,
    properties: {
      headline: { type: "string", maxLength: 60 },
      description: { type: "string", maxLength: 160 },
      bulletPoints: {
        type: "array",
        items: { type: "string" },
        minItems: 3,
        maxItems: 3,
      },
      tag: {
        type: "string",
        enum: ["thermal", "night-vision", "optics", "accessory"],
      },
    },
    required: ["headline", "description", "bulletPoints", "tag"],
  },
};

async function generateProductCopy(
  productName: string,
  specs: string,
): Promise<ProductCopy> {
  const response = await client.messages.create({
    model: "claude-opus-4-5",
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    tools: [TOOL],
    tool_choice: { type: "tool", name: "emit_product_copy" },
    messages: [{ role: "user", content: `Product: ${productName}\nSpecs: ${specs}` }],
  });

  const toolUse = response.content.find((b) => b.type === "tool_use");
  if (!toolUse) throw new Error(`No tool_use block (stop_reason=${response.stop_reason})`);

  return ProductCopySchema.parse(toolUse.input);
}

type Product = { name: string; specs: string };
type Result =
  | { status: "ok"; product: Product; copy: ProductCopy }
  | { status: "error"; product: Product; error: string };

async function processBatch(products: Product[]): Promise<Result[]> {
  return Promise.all(
    products.map(async (product) => {
      try {
        const copy = await generateProductCopy(product.name, product.specs);
        return { status: "ok" as const, product, copy };
      } catch (err) {
        return {
          status: "error" as const,
          product,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }),
  );
}

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY is not set");
    process.exit(1);
  }

  const results = await processBatch([
    { name: "HIKMICRO Falcon FQ35", specs: "35mm lens, 384x288 sensor, 50Hz, WiFi" },
    { name: "Pulsar Axion 2 XQ35 LRF", specs: "35mm, 320x240, laser rangefinder, 1800m range" },
    { name: "ThermTec Cyclops 335P", specs: "35mm, 384x288, 50Hz, OLED display, app control" },
  ]);

  console.log(JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});