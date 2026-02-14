import pytest
from backend.knowledge_gap.service import (
    detect_topic_sparsity, detect_incomplete_plans, detect_unresolved_questions,
    detect_decision_without_justification, detect_abandoned_topics
)
from backend.knowledge_gap.config import config
from backend.knowledge_gap.schema import KnowledgeGapCreate
import datetime as dt

def test_topic_sparsity():
    topics = [
        {'name': 'A', 'mention_count': 1, 'total_mentions': 10, 'memory_ids': ['1']},
        {'name': 'B', 'mention_count': 9, 'total_mentions': 10, 'memory_ids': ['2']},
    ]
    dominant = ['B']
    gaps = detect_topic_sparsity(topics, dominant)
    assert any(gap.topic_name == 'A' for gap in gaps)

def test_incomplete_plan():
    plans = [
        {'plan_name': 'Deploy', 'steps': ['build'], 'memory_ids': ['1']},
        {'plan_name': 'Full', 'steps': ['a', 'b', 'c'], 'memory_ids': ['2']},
    ]
    gaps = detect_incomplete_plans(plans, [])
    assert any(gap.topic_name == 'Deploy' for gap in gaps)

def test_unresolved_questions():
    memories = [
        {'id': '1', 'summary': 'What is X?', 'resolved': False},
        {'id': '2', 'summary': 'All done.', 'resolved': True},
    ]
    gaps = detect_unresolved_questions(memories)
    assert any('What is X?' in gap.description for gap in gaps)

def test_decision_without_justification():
    def fake_llm_validate(m): return False
    memories = [
        {'id': '1', 'summary': 'We decided to proceed.', 'is_decision': True},
        {'id': '2', 'summary': 'No decision.', 'is_decision': False},
    ]
    gaps = detect_decision_without_justification(memories, fake_llm_validate)
    assert any('decision_without_justification' == gap.gap_type for gap in gaps)

def test_abandoned_topics():
    now = dt.datetime.utcnow()
    topics = [
        {'name': 'Old', 'last_mention': now - dt.timedelta(days=30), 'memory_ids': ['1']},
        {'name': 'Recent', 'last_mention': now, 'memory_ids': ['2']},
    ]
    gaps = detect_abandoned_topics(topics)
    assert any(gap.topic_name == 'Old' for gap in gaps)
