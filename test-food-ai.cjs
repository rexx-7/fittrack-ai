const fs = require("fs");

async function testFoodAI() {
  const imagePath = process.argv[2];

  if (!imagePath || !fs.existsSync(imagePath)) {
    console.error(
      'Usage: node test-food-ai.cjs "C:\\path\\to\\food.jpg"'
    );
    process.exit(1);
  }

  const image = fs.readFileSync(imagePath);
  const imageBase64 = image.toString("base64");

  let mimeType = "image/jpeg";

  if (imagePath.toLowerCase().endsWith(".png")) {
    mimeType = "image/png";
  } else if (imagePath.toLowerCase().endsWith(".webp")) {
    mimeType = "image/webp";
  }

  try {
    const response = await fetch(
      "http://localhost:3000/api/analyze-food",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          imageBase64,
          mimeType,
        }),
      }
    );

    const result = await response.json();

    console.log("HTTP status:", response.status);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error("Request failed:", error.message);
  }
}

testFoodAI();