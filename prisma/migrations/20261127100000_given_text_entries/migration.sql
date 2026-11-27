-- CreateTable
CREATE TABLE "GivenText" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GivenText_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Entry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceId" TEXT,
    "kind" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "days" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "time" TEXT,
    "date" DATE,
    "numbers" JSONB,
    "quote" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Entry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GivenText_userId_createdAt_idx" ON "GivenText"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Entry_userId_kind_idx" ON "Entry"("userId", "kind");

-- CreateIndex
CREATE INDEX "Entry_userId_topic_idx" ON "Entry"("userId", "topic");

-- AddForeignKey
ALTER TABLE "GivenText" ADD CONSTRAINT "GivenText_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entry" ADD CONSTRAINT "Entry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entry" ADD CONSTRAINT "Entry_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "GivenText"("id") ON DELETE CASCADE ON UPDATE CASCADE;

