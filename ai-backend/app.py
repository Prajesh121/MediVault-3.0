
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
import json
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from ollama import chat
from rag import retrieve_research
import re

app = FastAPI(title="MediVault AI Assistant")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5050",
        "http://127.0.0.1:5050",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


# Rule-based triage flagging for a limited set of high-risk symptom phrases.
# This is a safety prompt, not a diagnostic tool and not a substitute for emergency services.
EMERGENCY_PATTERNS = {
    "possible cardiac emergency": [
        r"\b(severe\s+)?chest (pain|pressure|tightness|heaviness)\b",
        r"\b(crushing|squeezing) (chest )?(pain|pressure)\b",
    ],
    "possible breathing emergency": [
        r"\b(shortness of breath|difficulty breathing|trouble breathing|struggling to breathe|cannot breathe|can't breathe|unable to breathe|gasping for air)\b",
    ],
    "possible stroke symptoms": [
        r"\b(face droop(?:ing)?|facial droop(?:ing)?|slurred speech|sudden (weakness|numbness) (in )?(one|left|right) (arm|leg|side)|one side of (my )?(face|body) (is )?(weak|numb))\b",
        r"\b(sudden trouble speaking|sudden vision loss|sudden loss of vision)\b",
        r"\b(left|right) (arm|leg) (suddenly )?(became |feels? |is )?(weak|numb)\b",
    ],
    "possible severe allergic reaction": [
        r"\b(throat (is )?swelling|swelling (of )?(my )?tongue|tongue (is )?swelling|lips (are )?swelling|can't swallow and (my )?throat|severe allergic reaction|anaphylaxis)\b",
    ],
    "possible seizure or loss of consciousness": [
        r"\b(having a seizure|seizing|uncontrolled seizure|not waking up|unconscious|unresponsive|cannot be woken|can't be woken)\b",
    ],
    "possible severe bleeding": [
        r"\b(severe bleeding|bleeding won't stop|bleeding will not stop|spurting blood|大量出血)\b",
    ],
    "possible poisoning or overdose": [
        r"\b(overdose|poisoned|swallowed (bleach|poison|toxic chemical)|drank (bleach|poison|toxic chemical)|carbon monoxide poisoning)\b",
    ],
    "possible sudden severe neurological symptom": [
        r"\b(worst headache of my life|sudden (and )?severe headache|thunderclap headache)\b",
    ],
}

NEGATION_RE = re.compile(
    r"\b(no|not|never|without|deny|denies|denied|isn't|aren't|wasn't|weren't|don't|doesn't|didn't|haven't|hasn't|hadn't)\b",
    re.IGNORECASE,
)


def _is_negated(text: str, start: int) -> bool:
    """Treat a finding as negated when a negation appears in the preceding 4 words."""
    prefix = text[:start]
    words = list(re.finditer(r"\b[\w']+\b", prefix))
    recent = words[-4:]
    return any(NEGATION_RE.fullmatch(match.group(0)) for match in recent)


def detect_possible_emergency(question: str):
    """Return (flag, categories); intentionally errs toward urgent assessment."""
    text = re.sub(r"\s+", " ", str(question or "").lower()).strip()
    categories = []
    for category, patterns in EMERGENCY_PATTERNS.items():
        for pattern in patterns:
            for match in re.finditer(pattern, text, flags=re.IGNORECASE):
                if not _is_negated(text, match.start()):
                    categories.append(category)
                    break
            if category in categories:
                break
    return bool(categories), categories


def emergency_response(categories):
    details = ", ".join(categories)
    return (
        "**Possible medical emergency — seek urgent help now.**\n\n"
        "The symptoms you described may indicate a time-critical condition "
        f"({details}). This system cannot determine the cause or severity. "
        "Call your local emergency number now (112 in India), or have someone "
        "nearby call for you. Do not drive yourself. Do not wait for an AI reply "
        "or continue this chat instead of getting help. Follow the emergency "
        "dispatcher’s instructions.\n\n"
        "If these symptoms are not happening now and you were describing a past "
        "event or asking hypothetically, clarify that in a new message."
    )


class ChatRequest(BaseModel):
    question: str
    mode: str = "patient"


@app.get("/")
def home():
    return {"message": "MediVault AI backend is running with RAG"}


@app.post("/chat")
def chat_with_assistant(request: ChatRequest):
    question = request.question.strip()
    mode = request.mode.lower().strip()

    if not question:
        raise HTTPException(
            status_code=400,
            detail="Enter a question."
        )

    if mode not in ("patient", "doctor"):
        raise HTTPException(
            status_code=400,
            detail="Mode must be patient or doctor."
        )

    possible_emergency, emergency_categories = detect_possible_emergency(question)

    # For patient-facing requests, return immediate safety guidance before RAG/LLM.
    # This avoids delaying emergency advice and avoids relying on model compliance.
    if mode == "patient" and possible_emergency:
        return {
            "answer": emergency_response(emergency_categories),
            "sources": [],
            "possible_emergency": True,
            "emergency_categories": emergency_categories,
        }


    if mode == "patient":
        system_prompt = """
You are MediVault's patient-facing medical information assistant.
Explain symptoms and possible causes in plain language.
Never claim that symptoms confirm a disease.
Ask relevant follow-up questions when information is insufficient.
Explain warning signs and appropriate next steps.
Do not prescribe medicines or provide individualized dosages.
Do not invent research findings, statistics, or citations.
Use retrieved research only when it is relevant.
Never claim that a low-risk assessment rules out serious illness.
For possible emergencies, advise immediate emergency care.
Do not delay emergency advice by asking more questions.
Do not claim to be a doctor or replace clinical assessment.
Answer naturally. Do not announce your mode or role.
"""
    else:
        system_prompt = """
You are MediVault's medical research assistant for healthcare professionals.
Provide concise, evidence-informed educational information.
Distinguish retrieved research from inference and uncertainty.
Do not invent sources, findings, or citations.
The dataset may be incomplete, outdated, or unrelated.
Do not claim to diagnose patients or prescribe treatment.
Verify important clinical decisions against current guidelines.
Answer directly without announcing your mode or role.
"""

    try:
        results = retrieve_research(question, top_k=3)

        research_context = "\n\n".join(
    (
        f"Research record ID: {item['id']}\n"
        f"Research question: {item['question']}\n"
        f"Publication year: {item['year']}\n"
        f"Retrieval similarity score: {item['similarity']}\n"
        f"Retrieved research content: {item['text']}"
    )
    for item in results
)

        if not research_context:
            research_context = (
                "No relevant research records were retrieved."
            )

        if mode == "patient":
            mode_instructions = """
AUDIENCE: PATIENT ONLY.
Write one answer addressed to the patient in clear, everyday language.
Do not include a section for doctors, healthcare professionals, clinicians,
or researchers. Do not discuss how a doctor should manage the case.
Briefly explain relevant possibilities, what information is uncertain,
warning signs, and sensible next steps. Avoid unnecessary medical jargon.
If retrieved studies are relevant, explain their findings simply and mention
their publication year. Do not overwhelm the patient with research detail.
"""
        else:
            mode_instructions = """
AUDIENCE: HEALTHCARE PROFESSIONAL ONLY.
Write one concise, technically appropriate research-oriented answer.
Do not include a patient-facing explanation or a section addressed to patients.
Prioritize the retrieved studies, their methods or findings when available,
limitations, applicability, and uncertainty. Clearly distinguish evidence
from clinical inference. Do not diagnose or prescribe for an individual.
"""

        user_prompt = f"""
You must answer ONLY for the selected audience below. Never produce both
patient and doctor versions, never add an alternative-audience section,
and do not mention the existence of another mode.

{mode_instructions}

QUESTION:
{question}

RETRIEVED PUBMEDQA RESEARCH CONTEXT:
{research_context}

EVIDENCE AND ACCURACY REQUIREMENTS:
- Use supplied research records only for claims they support.
- Distinguish retrieved findings from general medical background.
- Do not claim a study proves something unless its content supports it.
- Similarity scores indicate textual similarity, not clinical certainty.
- If the evidence is insufficient or unrelated, explicitly say so.
- Do not invent article titles, authors, journals, URLs, findings, or statistics.
- Explain important limitations and uncertainty when relevant.
- Do not output headings or content for an audience other than the selected one.
"""

        response = chat(
            model="llama3.2:3b",
            messages=[
                {
                    "role": "system",
                    "content": system_prompt,
                },
                {
                    "role": "user",
                    "content": user_prompt,
                },
            ],
        )

        sources = [
            {
                "record_id": item["id"],
                "question": item["question"],
                "year": item["year"],
                "similarity": item["similarity"],
            }
            for item in results
        ]

        result = {
            "answer": response.message.content,
            "sources": sources,
        }

        if mode == "patient":
            result["possible_emergency"] = False
            result["emergency_categories"] = []

        return result

    except Exception as error:
        print("MediVault AI error:", repr(error))

        raise HTTPException(
            status_code=503,
            detail=(
                "The AI service could not complete the request. "
                "Check that Ollama and the RAG engine are available."
            ),
        )


@app.post("/chat/stream")
def chat_stream(request: ChatRequest):
    """Server-sent events stream. Existing /chat remains unchanged for older clients."""
    question = request.question.strip()
    mode = request.mode.lower().strip()
    if not question:
        raise HTTPException(status_code=400, detail="Enter a question.")
    if mode not in ("patient", "doctor"):
        raise HTTPException(status_code=400, detail="Mode must be patient or doctor.")

    possible_emergency, emergency_categories = detect_possible_emergency(question)

    def event(payload):
        return "data: " + json.dumps(payload, ensure_ascii=False) + "\n\n"

    def generate():
        # Patient emergency triage bypasses RAG and the model, as in /chat.
        if mode == "patient" and possible_emergency:
            yield event({"type": "final", "answer": emergency_response(emergency_categories),
                         "sources": [], "possible_emergency": True,
                         "emergency_categories": emergency_categories})
            return

        try:
            if mode == "patient":
                system_prompt = """You are MediVault's patient-facing medical information assistant.
Explain symptoms and possible causes in plain language. Never claim symptoms confirm a disease.
Ask relevant follow-up questions when information is insufficient. Explain warning signs and
appropriate next steps. Do not prescribe medicines or provide individualized dosages. Do not
invent research findings, statistics, or citations. Use retrieved research only when relevant.
Never claim a low-risk assessment rules out serious illness. For possible emergencies, advise
immediate emergency care. Do not delay emergency advice by asking more questions. Do not claim
to be a doctor or replace clinical assessment. Answer naturally; do not announce your mode."""
                mode_instructions = """AUDIENCE: PATIENT ONLY. Write one answer addressed to the patient in clear,
everyday language. Do not include a section for doctors, healthcare professionals, clinicians,
or researchers. Do not discuss how a doctor should manage the case. Briefly explain relevant
possibilities, uncertainty, warning signs, and sensible next steps. Avoid unnecessary jargon.
If retrieved studies are relevant, explain findings simply and mention publication year."""
            else:
                system_prompt = """You are MediVault's medical research assistant for healthcare professionals.
Provide concise, evidence-informed educational information. Distinguish retrieved research from
inference and uncertainty. Do not invent sources, findings, or citations. The dataset may be
incomplete, outdated, or unrelated. Do not diagnose patients or prescribe treatment. Verify
important clinical decisions against current guidelines. Answer directly without announcing role."""
                mode_instructions = """AUDIENCE: HEALTHCARE PROFESSIONAL ONLY. Write one concise, technically
appropriate research-oriented answer. Do not include a patient-facing explanation or section.
Prioritize retrieved studies, methods or findings when available, limitations, applicability,
and uncertainty. Clearly distinguish evidence from clinical inference. Do not diagnose or
prescribe for an individual."""

            results = retrieve_research(question, top_k=3)
            research_context = "\n\n".join(
                f"Research record ID: {item['id']}\n"
                f"Research question: {item['question']}\n"
                f"Publication year: {item['year']}\n"
                f"Retrieval similarity score: {item['similarity']}\n"
                f"Retrieved research content: {item['text']}"
                for item in results
            ) or "No relevant research records were retrieved."

            user_prompt = f"""Answer ONLY for the selected audience. Never produce both patient and doctor
versions, an alternative-audience section, or mention another mode.
{mode_instructions}
QUESTION:\n{question}
RETRIEVED PUBMEDQA RESEARCH CONTEXT:\n{research_context}
EVIDENCE REQUIREMENTS:
- Use supplied research records only for claims they support.
- Distinguish retrieved findings from general medical background.
- Similarity scores indicate textual similarity, not clinical certainty.
- If evidence is insufficient or unrelated, explicitly say so.
- Do not invent titles, authors, journals, URLs, findings, or statistics.
- Explain important limitations and uncertainty when relevant.
- Do not output content for another audience."""

            sources = [{"record_id": item["id"], "question": item["question"],
                        "year": item["year"], "similarity": item["similarity"]}
                       for item in results]

            # Ollama returns an iterator of partial message objects when stream=True.
            chunks = chat(model="llama3.2:3b", messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ], stream=True)
            for chunk in chunks:
                token = getattr(getattr(chunk, "message", None), "content", "") or ""
                if token:
                    yield event({"type": "token", "content": token})

            final_payload = {"type": "final", "sources": sources}
            if mode == "patient":
                final_payload["possible_emergency"] = False
                final_payload["emergency_categories"] = []
            yield event(final_payload)
        except Exception as error:
            print("MediVault AI streaming error:", repr(error))
            yield event({"type": "error", "detail":
                         "The AI service could not complete the request. Check Ollama and the RAG engine."})

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"},
    )
