import "dotenv/config";
import { isNull, or, ne } from "drizzle-orm";
import { db } from "~/db/client";
import { itemsTable } from "~/db/schema";
import { embeddingService } from "~/services/search/embedding.service";
import { vectorIndexService } from "~/services/search/vector-index.service";

async function main() {
  const forceAll = process.argv.includes("--all");
  const model = embeddingService.modelName;

  console.log(
    `Backfilling embeddings using model: ${model} (forceAll=${forceAll})`,
  );

  const targets = await db
    .select({ id: itemsTable.id, title: itemsTable.title })
    .from(itemsTable)
    .where(
      forceAll
        ? undefined
        : or(
            isNull(itemsTable.textEmbedding),
            ne(itemsTable.embeddingModel, model),
          ),
    );

  console.log(`Found ${targets.length} item(s) to index.`);
  if (targets.length === 0) {
    process.exit(0);
  }

  let succeeded = 0;
  let imagesIndexed = 0;
  let failed = 0;
  const startedAt = Date.now();

  for (let i = 0; i < targets.length; i++) {
    const item = targets[i]!;
    const res = await vectorIndexService.indexItem(item.id);
    if (res.textOk) {
      succeeded++;
    } else {
      failed++;
    }
    if (res.imageOk) {
      imagesIndexed++;
    }
    if ((i + 1) % 10 === 0 || i + 1 === targets.length) {
      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
      console.log(
        `[${i + 1}/${targets.length}] text=${succeeded} images=${imagesIndexed} failed=${failed} (${elapsedSec}s)`,
      );
    }
  }

  console.log(
    `Done: ${succeeded} text indexed, ${imagesIndexed} images indexed, ${failed} failed.`,
  );
  process.exit(failed > 0 && succeeded === 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("Backfill failed:", err);
  process.exit(1);
});
