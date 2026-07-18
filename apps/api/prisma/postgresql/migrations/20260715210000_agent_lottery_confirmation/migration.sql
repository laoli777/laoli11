ALTER TABLE "WebsiteLotteryOption" ADD COLUMN "requiresCustomInput" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "WebsiteLotteryDraw" ADD COLUMN "confirmation" INTEGER;
ALTER TABLE "WebsiteLotteryDraw" ADD COLUMN "customContent" TEXT;
ALTER TABLE "WebsiteLotteryDraw" ADD COLUMN "decidedAt" TIMESTAMP(3);

UPDATE "WebsiteLotteryOption"
SET "requiresCustomInput" = true
WHERE "label" LIKE '%自定义%';

-- Draws created before this protocol were already treated as final results.
UPDATE "WebsiteLotteryDraw"
SET "confirmation" = 1, "decidedAt" = "drawnAt"
WHERE "confirmation" IS NULL;

ALTER TABLE "WebsiteLotteryDraw"
ADD CONSTRAINT "WebsiteLotteryDraw_confirmation_check"
CHECK ("confirmation" IS NULL OR "confirmation" IN (0, 1));
