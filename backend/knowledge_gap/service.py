import datetime as dt
from typing import List, Dict, Any
from uuid import uuid4

try:
    from knowledge_gap.kg_config import config
    from knowledge_gap.models import KnowledgeGapMongo
    from knowledge_gap.schema import KnowledgeGapCreate
    from knowledge_gap.storage import mongo
except ImportError:
    from kg_config import config
    from models import KnowledgeGapMongo
    from schema import KnowledgeGapCreate
    from storage import mongo

# --- Topic Sparsity Detection ---
def detect_topic_sparsity(topics: List[Dict], dominant_topics: List[str]) -> List[KnowledgeGapCreate]:
    gaps = []
    for topic in topics:
        if topic['mention_count'] < config.TOPIC_SPARSITY_THRESHOLD * topic['total_mentions']:
            gaps.append(KnowledgeGapCreate(
                topic_name=topic['name'],
                gap_type="topic_sparsity",
                description=f"Topic '{topic['name']}' is underdeveloped compared to dominant topics.",
                severity_score=config.SPARSITY_WEIGHT,
                supporting_memory_ids=topic['memory_ids']
            ))
    return gaps

# --- Incomplete Plan Detection ---
def detect_incomplete_plans(plans: List[Dict], all_memories: List[Dict]) -> List[KnowledgeGapCreate]:
    gaps = []
    for plan in plans:
        if len(plan['steps']) < config.PLAN_COMPLETENESS_MIN_STEPS:
            gaps.append(KnowledgeGapCreate(
                topic_name=plan['plan_name'],
                gap_type="incomplete_plan",
                description=f"Plan '{plan['plan_name']}' is missing logical steps.",
                severity_score=config.SPARSITY_WEIGHT,
                supporting_memory_ids=plan['memory_ids']
            ))
    return gaps

# --- Unresolved Question Detection ---
def detect_unresolved_questions(memories: List[Dict]) -> List[KnowledgeGapCreate]:
    gaps = []
    for m in memories:
        if '?' in m['summary'] and not m.get('resolved'):
            gaps.append(KnowledgeGapCreate(
                topic_name=m.get('topic', 'unknown'),
                gap_type="unresolved_question",
                description=f"Unresolved question: {m['summary']}",
                severity_score=config.UNRESOLVED_WEIGHT,
                supporting_memory_ids=[m['id']]
            ))
    return gaps

# --- Decision Without Justification ---
def detect_decision_without_justification(memories: List[Dict], llm_validate) -> List[KnowledgeGapCreate]:
    gaps = []
    for m in memories:
        if m.get('is_decision') and not llm_validate(m):
            gaps.append(KnowledgeGapCreate(
                topic_name=m.get('topic', 'unknown'),
                gap_type="decision_without_justification",
                description=f"Decision without justification: {m['summary']}",
                severity_score=config.JUSTIFICATION_WEIGHT,
                supporting_memory_ids=[m['id']]
            ))
    return gaps

# --- Abandoned Topic Detection ---
def detect_abandoned_topics(topics: List[Dict]) -> List[KnowledgeGapCreate]:
    gaps = []
    now = dt.datetime.utcnow()
    for topic in topics:
        last_mention = topic.get('last_mention')
        if last_mention and (now - last_mention).days > config.ABANDONED_TOPIC_DECAY_DAYS:
            gaps.append(KnowledgeGapCreate(
                topic_name=topic['name'],
                gap_type="abandoned_topic",
                description=f"Topic '{topic['name']}' shows strong initial activity but decayed without closure.",
                severity_score=config.ABANDONMENT_WEIGHT,
                supporting_memory_ids=topic['memory_ids']
            ))
    return gaps

# --- Main Detection Pipeline ---
async def run_gap_detection(llm_validate):
    db = mongo._get_db()
    col = db[config.KNOWLEDGE_GAPS_COLLECTION]
    # Fetch topics, plans, memories from MongoDB
    # Topics: aggregate by topic field in file_metadata
    topics = []
    topic_cursor = db["file_metadata"].aggregate([
        {"$unwind": "$extra_meta.topics"},
        {"$group": {
            "_id": "$extra_meta.topics",
            "mention_count": {"$sum": 1},
            "memory_ids": {"$addToSet": "$file_hash"},
            "last_mention": {"$max": "$ingested_at"}
        }}
    ])
    topics = [
        {
            "name": t["_id"],
            "mention_count": t["mention_count"],
            "memory_ids": t["memory_ids"],
            "last_mention": dt.datetime.fromisoformat(t["last_mention"]) if t.get("last_mention") else None,
            "total_mentions": t["mention_count"]
        }
        async for t in topic_cursor
    ]
    # Dominant topics: top 3 by mention_count
    dominant_topics = sorted(topics, key=lambda x: x["mention_count"], reverse=True)[:3]
    dominant_topics = [t["name"] for t in dominant_topics]

    # Plans: find memories with extra_meta.plan == True
    plans = []
    async for m in db["file_metadata"].find({"extra_meta.plan": True}):
        plans.append({
            "plan_name": m.get("summary", "unknown"),
            "steps": m.get("extra_meta", {}).get("plan_steps", []),
            "memory_ids": [m["file_hash"]]
        })

    # Memories: all from file_metadata
    memories = [m async for m in db["file_metadata"].find({})]

    gaps = []
    gaps += detect_topic_sparsity(topics, dominant_topics)
    gaps += detect_incomplete_plans(plans, memories)
    gaps += detect_unresolved_questions(memories)
    gaps += detect_decision_without_justification(memories, llm_validate)
    gaps += detect_abandoned_topics(topics)


    for gap in gaps:
        exists = await col.find_one({
            "topic_name": gap.topic_name,
            "gap_type": gap.gap_type,
            "description": gap.description
        })
        if not exists:
            doc = KnowledgeGapMongo(
                topic_name=gap.topic_name,
                gap_type=gap.gap_type,
                description=gap.description,
                severity_score=gap.severity_score,
                supporting_memory_ids=gap.supporting_memory_ids,
                created_at=dt.datetime.utcnow(),
                resolved=False
            )
            await col.insert_one(doc.to_dict())
    return gaps

# --- Query Functions ---
async def get_gaps(high_severity: bool = False):
    db = mongo._get_db()
    col = db[config.KNOWLEDGE_GAPS_COLLECTION]
    query = {"resolved": False}
    if high_severity:
        query["severity_score"] = {"$gt": 0.8}
    docs = await col.find(query).to_list(length=1000)
    return docs

async def get_gap_by_id(gap_id: str):
    db = mongo._get_db()
    col = db[config.KNOWLEDGE_GAPS_COLLECTION]
    doc = await col.find_one({"_id": gap_id})
    return doc

async def resolve_gap(gap_id: str):
    db = mongo._get_db()
    col = db[config.KNOWLEDGE_GAPS_COLLECTION]
    result = await col.update_one({"_id": gap_id}, {"$set": {"resolved": True}})
    return result.modified_count > 0
