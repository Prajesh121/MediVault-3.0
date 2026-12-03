
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from ollama import chat
from rag import retrieve_research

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

    emergency_terms = [
        "difficulty breathing",
        "can't breathe",
        "cannot breathe",
        "severe chest pain",
        "unconscious",
        "not waking up",
        "sudden weakness",
        "face drooping",
        "seizure",
        "confusion",
        "blue lips",
    ]

    possible_emergency = any(
        term in question.lower()
        for term in emergency_terms
    )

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
                f"Year: {item['year']}\n"
                f"Retrieved text: {item['text']}"
            )
            for item in results
        )

        if not research_context:
            research_context = (
                "No relevant research records were retrieved."
            )

        user_prompt = f"""
Question:
{question}

Retrieved PubMedQA research context:
{research_context}

Use only relevant evidence from the supplied context.
If evidence is insufficient or unrelated, say so.
Do not fabricate article titles, authors, journals, or URLs.

For patient questions, explain possible causes, warning signs,
and appropriate next steps in plain language.
For doctor questions, summarize relevant research and limitations.
"""

        if mode == "patient" and possible_emergency:
            user_prompt += """
IMPORTANT: Possible emergency warning signs were detected.
Advise immediate emergency assessment first.
Do not delay this advice with follow-up questions.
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
            result["possible_emergency"] = possible_emergency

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
