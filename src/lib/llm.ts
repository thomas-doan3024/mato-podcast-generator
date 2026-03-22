import { GoogleGenerativeAI } from "@google/generative-ai";
import { EpisodeScript, ScriptLine } from "./types";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

const SYSTEM_PROMPT = `You are a podcast script writer. Generate a natural-sounding dialogue between two podcast hosts.

RULES:
- Host A is named "Alex" and Host B is named "Sam"
- Write exactly 4-6 exchanges (each exchange is one line from each host, so 8-12 total lines)
- Keep each line under 3 sentences for natural TTS output
- Make the conversation flow naturally with reactions, follow-ups, and humor
- Include a brief intro and wrap-up

RESPOND WITH ONLY valid JSON in this exact format (no markdown, no code fences):
{
  "title": "Episode title here",
  "hosts": { "A": "Alex", "B": "Sam" },
  "exchanges": [
    { "host": "A", "name": "Alex", "text": "Line text here" },
    { "host": "B", "name": "Sam", "text": "Response text here" }
  ]
}`;

export async function generateScript(topic: string): Promise<EpisodeScript> {
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

  const result = await model.generateContent({
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `${SYSTEM_PROMPT}\n\nTopic: ${topic}`,
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.9,
      maxOutputTokens: 2048,
      responseMimeType: "application/json",
    },
  });

  const responseText = result.response.text();

  let parsed: unknown;
  try {
    parsed = JSON.parse(responseText);
  } catch {
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error(
        `LLM returned malformed output — could not extract JSON: ${responseText.slice(0, 200)}`
      );
    }
    parsed = JSON.parse(jsonMatch[0]);
  }

  const script = parsed as EpisodeScript;
  validateScript(script);

  return script;
}

function validateScript(script: EpisodeScript): void {
  if (!script.title || typeof script.title !== "string") {
    throw new Error("Script missing valid title");
  }

  if (!script.hosts?.A || !script.hosts?.B) {
    throw new Error("Script missing host names");
  }

  if (!Array.isArray(script.exchanges) || script.exchanges.length < 4) {
    throw new Error(
      `Script has ${script.exchanges?.length ?? 0} exchanges, need at least 4`
    );
  }

  for (const line of script.exchanges) {
    if (!["A", "B"].includes(line.host)) {
      throw new Error(`Invalid host identifier: ${line.host}`);
    }
    if (!line.text || typeof line.text !== "string" || line.text.length < 5) {
      throw new Error(`Script line has invalid text: "${line.text}"`);
    }
  }
}
