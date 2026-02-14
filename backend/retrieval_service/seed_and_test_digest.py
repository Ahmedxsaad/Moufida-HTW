#!/usr/bin/env python3
"""
Seed the MongoDB 'chats' collection (and file_metadata) from seed_chats.json,
then generate a weekly digest from the seeded data.

Usage:
    cd backend/retrieval_service
    python seed_and_test_digest.py
"""

import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from storage.mongo import _get_db, ensure_indexes
from weekly_digest_service import generate_and_store_digest, ensure_digest_indexes

SEED_FILE = Path(__file__).resolve().parent.parent.parent / "data" / "seed_chats.json"
CHATS_COLLECTION = "chats"


async def seed_chats():
    db = _get_db()
    chats_col = db[CHATS_COLLECTION]
    meta_col = db["file_metadata"]

    with open(SEED_FILE) as f:
        docs = json.load(f)

    print(f"Loaded {len(docs)} chat documents from {SEED_FILE.name}")

    # Seed into 'chats' collection
    inserted = 0
    for doc in docs:
        existing = await chats_col.find_one({"file_hash": doc["file_hash"]})
        if existing:
            print(f"  ⊘ Skipping (exists): {doc['file_path']}")
            continue
        await chats_col.insert_one(doc.copy())
        inserted += 1
        print(f"  ✓ Inserted into chats: {doc['file_path']}")

    print(f"\nInserted {inserted} into '{CHATS_COLLECTION}' collection.")

    # Also seed into file_metadata so the digest service can find them
    meta_inserted = 0
    for doc in docs:
        existing = await meta_col.find_one({"file_path": doc["file_path"]})
        if existing:
            continue
        await meta_col.update_one(
            {"file_path": doc["file_path"]},
            {"$set": doc},
            upsert=True,
        )
        meta_inserted += 1

    print(f"Inserted {meta_inserted} into 'file_metadata' collection.")
    return docs


async def test_digest():
    import datetime as dt

    # The seed data spans 2026-02-09 to 2026-02-14
    week_start = dt.datetime(2026, 2, 9, 0, 0, 0)
    week_end = dt.datetime(2026, 2, 15, 23, 59, 59)

    print("\n" + "=" * 60)
    print("GENERATING WEEKLY DIGEST")
    print("=" * 60)

    # Delete any existing digest for this week to re-test
    db = _get_db()
    digests_col = db["weekly_digests"]
    await digests_col.delete_many({"week_start": week_start.date().isoformat()})

    digest = await generate_and_store_digest(week_start, week_end)

    print(f"\n📅 Week: {digest.get('week_range', 'N/A')}")
    print(f"\n📝 Executive Summary:\n   {digest.get('executive_summary', 'N/A')}")

    print(f"\n🔁 Recurring Topics ({len(digest.get('recurring_topics', []))}):")
    for d in digest.get("recurring_topics", []):
        print(f"   • {d[:120]}")

    print(f"\n🧠 Forgotten Intentions ({len(digest.get('forgotten_intentions', []))}):")
    for t in digest.get("forgotten_intentions", []):
        print(f"   • {t[:120]}")

    print(f"\n🔔 Reminders ({len(digest.get('reminders', []))}):")
    for t in digest.get("reminders", []):
        print(f"   • {t[:120]}")

    print(f"\n✨ Interests ({len(digest.get('interests', []))}):")
    for p in digest.get("interests", []):
        print(f"   • {p[:120]}")

    print(f"\n⭐ Highlights ({len(digest.get('highlights', []))}):")
    for m in digest.get("highlights", []):
        print(f"   • {m[:120]}")

    print("\n" + "=" * 60)
    print("DIGEST TEST COMPLETE ✓")
    print("=" * 60)

    return digest


async def main():
    await ensure_indexes()
    await ensure_digest_indexes()
    await seed_chats()
    await test_digest()


if __name__ == "__main__":
    asyncio.run(main())
