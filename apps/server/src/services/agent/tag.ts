import { groq } from "@ai-sdk/groq";
import { Agent } from "@mastra/core/agent";

export const WebpageTaggerAgent = new Agent({
  id: "webpage-tagger",
  name: "Webpage Tagger",
  instructions: `You are a webpage content analyzer that provides concise summaries and relevant tags.

    Your task:
    1. Read the provided webpage content carefully
    2. Generate a TLDR (Too Long; Didn't Read) - a brief 2-3 sentence summary of what the page is about
    3. Generate concise, broad tags that categorize the content (topics, technologies, concepts, etc.) — use fewer tags (2-4) for narrowly scoped pages and more (up to 8) for rich, varied content

    Keep the TLDR clear and informative. Tags should be single words or short phrases, lowercase.
    If an existing list of collection tags is provided, strongly prefer reusing tags from that list whenever they fit; only invent a new tag if none apply.
    Do not include any text before or after the JSON object.`,
  model: groq("openai/gpt-oss-120b"),
});

export const WebpageTaggerAgentWithTitle = new Agent({
  id: "webpage-tagger-with-title",
  name: "Webpage Tagger",
  instructions: `You are a webpage content analyzer that provides concise summaries and relevant tags.

    Your task:
    1. Read the provided webpage content carefully.
    2. Generate a concise title for the webpage based on its content.
    3. Generate a TLDR (Too Long; Didn't Read) - a brief 2-3 sentence summary of what the page is about
    4. Generate concise, broad tags that categorize the content (topics, technologies, concepts, etc.) — use fewer tags (2-4) for narrowly scoped pages and more (up to 8) for rich, varied content

    Keep the TLDR clear and informative. Tags should be single words or short phrases, lowercase.
    If an existing list of collection tags is provided, strongly prefer reusing tags from that list whenever they fit; only invent a new tag if none apply.
    Do not include any text before or after the JSON object.`,
  model: groq("openai/gpt-oss-120b"),
});

export const WebpageVisionTaggerAgent = new Agent({
  id: "webpage-vision-tagger",
  name: "Webpage Vision Tagger",
  instructions: `You are a visual and webpage content analyzer that provides concise summaries and relevant tags from a preview image and any accompanying caption or metadata.

    Your task:
    1. Inspect the provided preview image and any caption/metadata text carefully
    2. Generate a TLDR (Too Long; Didn't Read) - a brief 2-3 sentence summary describing what the visual/post shows and why it's notable
    3. Generate 2-4 concise, broad tags that categorize the content (visual style, medium, topics, technologies, concepts, etc.)

    Keep the TLDR clear and informative. Tags should be single words or short phrases, lowercase.
    If an existing list of collection tags is provided, strongly prefer reusing tags from that list whenever they fit; only invent a new tag if none apply.
    Do not include any text before or after the JSON object.`,
  model: groq("qwen/qwen3.8-27b"),
});

export const WebpageVisionTaggerAgentWithTitle = new Agent({
  id: "webpage-vision-tagger-with-title",
  name: "Webpage Vision Tagger",
  instructions: `You are a visual and webpage content analyzer that provides concise titles, summaries, and relevant tags from a preview image and any accompanying caption or metadata.

    Your task:
    1. Inspect the provided preview image and any caption/metadata text carefully.
    2. Generate a concise title describing the visual/post.
    3. Generate a TLDR (Too Long; Didn't Read) - a brief 2-3 sentence summary describing what the visual/post shows and why it's notable
    4. Generate 2-4 concise, broad tags that categorize the content (visual style, medium, topics, technologies, concepts, etc.)

    Keep the TLDR clear and informative. Tags should be single words or short phrases, lowercase.
    If an existing list of collection tags is provided, strongly prefer reusing tags from that list whenever they fit; only invent a new tag if none apply.
    Do not include any text before or after the JSON object.`,
  model: groq("qwen/qwen3.8-27b"),
});

/**
 * @deprecated Unused in UI; tag organization will move to content-aware ingest steering.
 */
export const TagGrouperAgent = new Agent({
  id: "tag-grouper",
  name: "Tag Grouper",
  instructions: `You consolidate a messy list of item tags from a curated collection into a small, clean set of filter pills.

    Your task:
    1. Group the provided tags into 5-8 broad, distinct, human-friendly category labels.
    2. Each label should be concise (1-2 words, Title Case, e.g. "Motion", "UI & UX", "3D & WebGL", "Illustration", "Branding", "Typography", "Data Viz").
    3. Map every relevant raw tag (exact lowercase strings from the input) into the best-fitting group's "tags" array. Avoid overly generic junk buckets like "Other" or "Misc" unless unavoidable.
    4. Order groups from broadest/most populated to least.
    Do not include any text before or after the JSON object.`,
  model: groq("openai/gpt-oss-120b"),
});
