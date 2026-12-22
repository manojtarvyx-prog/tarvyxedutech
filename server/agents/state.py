"""Shared LangGraph AgentState and unique excuse dialogue generator."""
import random
from typing import Any, Callable, TypedDict


class AgentState(TypedDict, total=False):
    question: str
    portal_role: str
    user_id: int
    user_name: str
    profile: dict
    pages: dict
    history: list[dict]
    voice: bool
    is_long_task: bool
    excuse_dialogue: str
    selected_agents: list[str]
    agent_trace: list[dict]
    upcoming: list[dict]
    findings: dict[str, Any]
    target_url: str | None
    suggestion: list[str] | None
    final_answer: str
    get_db: Callable
    week_fn: Callable
    timetable_fn: Callable


EXCUSE_DIALOGUES_BY_CATEGORY = {
    "homework": [
        "Just a second! Let me call my Homework Monitor assistant to check your pending tasks.",
        "Hold on a moment — I'm walking over to check your assignment shelf right now.",
        "Give me one quick second; let me ask my homework specialist to pull up your due dates!",
    ],
    "exam": [
        "Just a moment! I'm calling my Exam Prep specialist to inspect your test schedule and scores.",
        "Hold on, let me go peek at the exam board and see what's coming up for you!",
        "Give me a second — I'll bring in my assessment assistant to review your readiness.",
    ],
    "timetable": [
        "Just a second! Let me call my Timetable Analyst to scan your schedule and find the exact slot.",
        "Hold on! I'm checking with my schedule coordinator to see your live classes and rooms.",
        "One moment while I go check the timetable wall for your upcoming sessions!",
    ],
    "join": [
        "Just a second! Let me send my Class Join scout to grab your live classroom link.",
        "Hold on! I'm checking which class is live right now so I can take you straight in.",
    ],
    "interest": [
        "Give me a moment! I'm asking my Interest Profiler to look at your favorite subjects and focus areas.",
        "Just a second — let me check with my learning coach on what topics you've been enjoying most!",
    ],
    "plan": [
        "Hang tight! I'm calling my Study Planner and Timetable assistants to map out your day.",
        "Just a second — let me gather my planning team so we build the smartest schedule for you!",
    ],
    "general": [
        "Just a second! Let me call my specialist assistants to check that for you.",
        "Hold on a moment, I'll go check the records and be right back with the details!",
        "One sec! Let me bring in my TarvyX assistant crew to look that up properly.",
        "Give me just a heartbeat — I'm sending my helper agents to gather everything you need!",
        "Wait a tiny moment! Let me check with my team behind the scenes so I give you the exact answer.",
    ],
}

_LAST_EXCUSE: dict[tuple[str, int], str] = {}


def pick_unique_excuse(owner: tuple[str, int], selected_agents: list[str]) -> str:
    """Pick a fresh, non-repeating conversational excuse dialogue based on active agents."""
    pool = list(EXCUSE_DIALOGUES_BY_CATEGORY["general"])
    joined = " ".join(selected_agents)
    if "class_join" in joined:
        pool = EXCUSE_DIALOGUES_BY_CATEGORY["join"] + pool
    elif "timetable" in joined or "study_planner" in joined:
        pool = EXCUSE_DIALOGUES_BY_CATEGORY["timetable"] + EXCUSE_DIALOGUES_BY_CATEGORY["plan"] + pool
    elif "exam" in joined or "quiz" in joined:
        pool = EXCUSE_DIALOGUES_BY_CATEGORY["exam"] + pool
    elif "homework" in joined or "project" in joined:
        pool = EXCUSE_DIALOGUES_BY_CATEGORY["homework"] + pool
    elif "interest" in joined or "progress" in joined or "mood" in joined:
        pool = EXCUSE_DIALOGUES_BY_CATEGORY["interest"] + pool

    last = _LAST_EXCUSE.get(owner)
    choices = [line for line in dict.fromkeys(pool) if line != last] or pool
    picked = random.choice(choices)
    _LAST_EXCUSE[owner] = picked
    return picked
