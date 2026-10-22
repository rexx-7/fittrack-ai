import { GoogleGenAI } from "@google/genai";
import cors from "cors";
import "dotenv/config";
import express from "express";
import rateLimit from "express-rate-limit";

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const geminiApiKey = process.env.GEMINI_API_KEY;
const groqApiKey = process.env.GROQ_API_KEY;
const ai = geminiApiKey ? new GoogleGenAI({ apiKey: geminiApiKey }) : null;

app.use(cors());
app.use(express.json({ limit: "8mb" }));

app.use(
  "/api/",
  rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  })
);

// Types for the AI-generated nutrition response.
type Nutrients = {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  fiber: number;
  sugar: number;
  saturatedFat: number;
  sodium: number;
  cholesterol: number;
};

type ScannedFood = Nutrients & {
  name: string;
  estimatedQuantity: string;
  estimatedGrams: number;
};

type FoodAnalysis = {
  foods: ScannedFood[];
  totals: Nutrients;
  confidence: "low" | "medium" | "high";
  notes: string;
};

const nutrientKeys: (keyof Nutrients)[] = [
  "calories",
  "protein",
  "carbs",
  "fats",
  "fiber",
  "sugar",
  "saturatedFat",
  "sodium",
  "cholesterol",
];

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function nonNegativeNumber(value: unknown): number {
  const number = Number(value);

  if (!Number.isFinite(number) || number < 0) {
    return 0;
  }

  return number;
}

function cleanString(
  value: unknown,
  fallback: string
): string {
  if (typeof value !== "string") {
    return fallback;
  }

  const trimmed = value.trim();

  return trimmed.length > 0 ? trimmed : fallback;
}

function normalizeFoodAnalysis(
  raw: unknown
): FoodAnalysis {
  if (!isRecord(raw) || !Array.isArray(raw.foods)) {
    throw new Error(
      "The AI response does not contain a valid foods array."
    );
  }

  const foods: ScannedFood[] = raw.foods
    .filter(isRecord)
    .map((food) => {
      const normalized: ScannedFood = {
        name: cleanString(food.name, "Unidentified food"),
        estimatedQuantity: cleanString(
          food.estimatedQuantity,
          "Estimated portion"
        ),
        estimatedGrams: nonNegativeNumber(
          food.estimatedGrams
        ),
        calories: nonNegativeNumber(food.calories),
        protein: nonNegativeNumber(food.protein),
        carbs: nonNegativeNumber(food.carbs),
        fats: nonNegativeNumber(food.fats),
        fiber: nonNegativeNumber(food.fiber),
        sugar: nonNegativeNumber(food.sugar),
        saturatedFat: nonNegativeNumber(
          food.saturatedFat
        ),
        sodium: nonNegativeNumber(food.sodium),
        cholesterol: nonNegativeNumber(food.cholesterol),
      };

      return normalized;
    });

  // Calculate totals on the server instead of relying on
  // totals supplied by the AI.
  const totals: Nutrients = {
    calories: 0,
    protein: 0,
    carbs: 0,
    fats: 0,
    fiber: 0,
    sugar: 0,
    saturatedFat: 0,
    sodium: 0,
    cholesterol: 0,
  };

  for (const food of foods) {
    for (const key of nutrientKeys) {
      totals[key] += food[key];
    }
  }

  for (const key of nutrientKeys) {
    totals[key] = Math.round(totals[key] * 100) / 100;
  }

  const confidenceValue = cleanString(
    raw.confidence,
    "low"
  ).toLowerCase();

  const confidence: FoodAnalysis["confidence"] =
    confidenceValue === "high" ||
    confidenceValue === "medium"
      ? confidenceValue
      : "low";

  return {
    foods,
    totals,
    confidence,
    notes: cleanString(
      raw.notes,
      "Nutrition values are estimates and may differ from the actual meal."
    ),
  };
}

// Backend health check.
app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "FitTrack AI backend is running.",
  });
});

// Analyze a food photograph.
app.post("/api/analyze-food", async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
    };

    if (
      typeof imageBase64 !== "string" ||
      typeof mimeType !== "string" ||
      !imageBase64 ||
      !mimeType
    ) {
      res.status(400).json({
        success: false,
        error: "An image and MIME type are required.",
      });
      return;
    }

    const allowedMimeTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedMimeTypes.includes(mimeType)) {
      res.status(400).json({
        success: false,
        error: "Use a JPEG, PNG, or WebP image.",
      });
      return;
    }

    // Support either raw Base64 or a data URL.
    const cleanBase64 = imageBase64.replace(
      /^data:image\/[a-zA-Z0-9.+-]+;base64,/,
      ""
    );

    // Reject malformed Base64 before sending it to Gemini.
    if (
      cleanBase64.length === 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(cleanBase64) ||
      cleanBase64.length % 4 === 1
    ) {
      res.status(400).json({
        success: false,
        error: "The image data is invalid.",
      });
      return;
    }

    const imageBuffer = Buffer.from(
      cleanBase64,
      "base64"
    );

    if (
      imageBuffer.length === 0 ||
      imageBuffer.length > 5 * 1024 * 1024
    ) {
      res.status(400).json({
        success: false,
        error: "The image must be smaller than 5 MB.",
      });
      return;
    }

    const prompt = `
You are an expert food-recognition and nutrition-estimation
assistant for the FitTrack AI application.

Your main task is to recognize food visible in the supplied
photograph and estimate its nutritional content.

FOOD RECOGNITION INSTRUCTIONS:

1. Carefully inspect the entire image for edible food.
2. Recognize common Indian foods, including roti, chapati,
   rice, dal, sabzi, paneer, eggs, chicken, fish, bread,
   fruits, vegetables, dosa, idli, poha, upma, paratha,
   biryani, and common snacks.
3. Food can be on a plate, in a bowl, in a lunchbox, or
   inside a cooking vessel.
4. Do not reject an image just because the background is
   cluttered, lighting is imperfect, or food occupies only
   part of the image.
5. If the exact food is uncertain, identify it using the
   most reasonable general name, such as "Indian curry",
   "cooked vegetables", or "cooked rice".
6. Identify separate foods separately when possible.
7. Estimate the edible portion in grams. Portion estimates
   must be reasonable but may be uncertain.
8. Estimate nutrients for the entire estimated portion,
   not per 100 grams unless the portion is 100 grams.
9. Do not claim certainty about hidden ingredients, oil,
   sauces, or cooking methods.
10. If food is visible but the exact identity is uncertain,
    still provide the best reasonable estimate and explain
    the uncertainty in notes.
11. Return an empty foods array only when no edible food
    can reasonably be identified or the image is too unclear
    to recognize any food.

Return ONLY valid JSON in the following structure:

{
  "foods": [
    {
      "name": "Cooked rice",
      "estimatedQuantity": "Approximately 1 bowl",
      "estimatedGrams": 180,
      "calories": 234,
      "protein": 4.3,
      "carbs": 51,
      "fats": 0.5,
      "fiber": 0.7,
      "sugar": 0.1,
      "saturatedFat": 0.1,
      "sodium": 2,
      "cholesterol": 0
    }
  ],
  "totals": {
    "calories": 234,
    "protein": 4.3,
    "carbs": 51,
    "fats": 0.5,
    "fiber": 0.7,
    "sugar": 0.1,
    "saturatedFat": 0.1,
    "sodium": 2,
    "cholesterol": 0
  },
  "confidence": "medium",
  "notes": "Estimated portion; actual quantity may differ."
}

IMPORTANT:

- The rice example demonstrates the required format only.
  Do not assume the photographed food is rice.
- All nutrient values must be non-negative numbers.
- Calories are in kcal.
- Protein, carbs, fats, fiber, sugar, and saturatedFat
  are in grams.
- Sodium and cholesterol are in milligrams.
- Totals must equal the sum of the individual foods.
- Confidence must be "low", "medium", or "high".
- Do not return Markdown or explanatory text outside JSON.
- If no food is identifiable, return an empty foods array,
  zero totals, low confidence, and explain why in notes.
- Do not provide medical advice.
`;

    let providerUsed: "gemini" | "groq" = "gemini";
    let result: FoodAnalysis | null = null;
    let geminiFailure: unknown = null;

    // Primary: Gemini. Any request, empty-response, JSON, or normalization
    // failure triggers the Groq fallback for this request.
    if (ai) {
      try {
        const geminiResponse = await ai.models.generateContent({
          model: "gemini-3.8-flash",
          contents: [
            { inlineData: { mimeType, data: imageBuffer.toString("base64") } },
            { text: prompt },
          ],
          config: {
            responseMimeType: "application/json",
            temperature: 0.2,
          },
        });

        const responseText = geminiResponse.text?.trim();
        if (!responseText) {
          throw new Error("Gemini returned an empty response.");
        }

        result = normalizeFoodAnalysis(JSON.parse(responseText) as unknown);
        console.log("Food analysis completed using Gemini.");
      } catch (error) {
        geminiFailure = error;
        providerUsed = "groq";
        console.error(
          "Gemini failed; automatically trying Groq:",
          error instanceof Error ? error.message : error
        );
      }
    } else {
      providerUsed = "groq";
      console.warn("GEMINI_API_KEY is missing; trying Groq.");
    }

    if (providerUsed === "groq") {
      if (!groqApiKey) {
        res.status(503).json({
          success: false,
          error: geminiFailure
            ? "Gemini failed and Groq is not configured. Check GEMINI_API_KEY and GROQ_API_KEY in Render."
            : "Gemini is not configured and Groq is unavailable. Add both API keys in Render.",
        });
        return;
      }

      try {
        const groqResponse = await fetch(
          "https://api.groq.com/openai/v1/chat/completions",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${groqApiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: process.env.GROQ_FOOD_MODEL || "qwen/qwen3.8-27b",
              messages: [{
                role: "user",
                content: [
                  { type: "text", text: prompt },
                  {
                    type: "image_url",
                    image_url: {
                      url: `data:${mimeType};base64,${imageBuffer.toString("base64")}`,
                    },
                  },
                ],
              }],
              response_format: { type: "json_object" },
              temperature: 0.2,
            }),
          }
        );

        const groqData = await groqResponse.json() as {
          error?: { message?: string };
          choices?: Array<{ message?: { content?: string | null } }>;
        };

        if (!groqResponse.ok) {
          throw new Error(
            groqData.error?.message || `Groq returned HTTP ${groqResponse.status}.`
          );
        }

        const responseText = groqData.choices?.[0]?.message?.content?.trim();
        if (!responseText) {
          throw new Error("Groq returned an empty response.");
        }

        result = normalizeFoodAnalysis(JSON.parse(responseText) as unknown);
        console.log("Food analysis completed using Groq fallback.");
      } catch (error) {
        console.error(
          "Groq fallback failed:",
          error instanceof Error ? error.message : error
        );
        res.status(502).json({
          success: false,
          error: `Food analysis failed. Gemini ${geminiFailure ? "was unavailable and " : "is unavailable; "}Groq also failed: ${error instanceof Error ? error.message : "Unknown error"}`,
        });
        return;
      }
    }

    if (!result) {
      res.status(502).json({
        success: false,
        error: "Neither Gemini nor Groq returned a usable food analysis.",
      });
      return;
    }

    console.log(`Food analysis completed using ${providerUsed}. Food items: ${result.foods.length}`);
    res.json({ success: true, provider: providerUsed, result });
  } catch (error) {
    console.error(
      "Food analysis failed:",
      error instanceof Error ? error.stack : error
    );

    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Food analysis failed. Please try again.",
    });
  }
});

// Export the Express app for Vercel Functions.
export default app;

// Keep the local development server working outside Vercel.
if (process.env.VERCEL !== "1") {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`FitTrack AI backend running on port ${PORT}`);
    console.log(`Health check: http://localhost:${PORT}`);
  });
}