
import json
from pathlib import Path

import torch
from sentence_transformers import SentenceTransformer


# ==================================================
# CONFIGURATION
# ==================================================

BASE_DIR = Path(__file__).resolve().parent

DATASET_PATH = (
    BASE_DIR
    / "dataset"
    / "pubmedqa"
    / "data"
    / "ori_pqal.json"
)

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"

DEFAULT_TOP_K = 3
MAX_TOP_K = 5

# Initial retrieval threshold, not a medically validated cutoff.
MIN_SIMILARITY = 0.35


# ==================================================
# LOAD DATASET
# ==================================================

def load_documents():
    if not DATASET_PATH.exists():
        raise FileNotFoundError(
            f"PubMedQA dataset not found: {DATASET_PATH}"
        )

    with open(DATASET_PATH, "r", encoding="utf-8") as file:
        data = json.load(file)

    documents = []

    for record_id, record in data.items():
        if not isinstance(record, dict):
            continue

        question = str(record.get("QUESTION", "")).strip()

        contexts = record.get("CONTEXTS", [])

        if isinstance(contexts, list):
            context_text = " ".join(
                str(item).strip()
                for item in contexts
                if item
            )
        else:
            context_text = str(contexts).strip()

        long_answer = str(
            record.get("LONG_ANSWER", "")
        ).strip()

        year = record.get("YEAR", "Unknown")

        if not question:
            continue

        searchable_text = (
            f"Research question: {question}\n"
            f"Research context: {context_text}\n"
            f"Research answer: {long_answer}"
        )

        documents.append({
            "id": str(record_id),
            "question": question,
            "year": str(year),
            "text": searchable_text,
        })

    if not documents:
        raise ValueError(
            "No valid research records were found."
        )

    return documents


# ==================================================
# INITIALIZE THE RAG ENGINE

import json
from pathlib import Path

import torch
from sentence_transformers import SentenceTransformer


# ==================================================
# CONFIGURATION
# ==================================================

BASE_DIR = Path(__file__).resolve().parent

DATASET_PATH = (
    BASE_DIR
    / "dataset"
    / "pubmedqa"
    / "data"
    / "ori_pqal.json"
)

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"

DEFAULT_TOP_K = 3
MAX_TOP_K = 5

# Initial retrieval threshold, not a medically validated cutoff.
MIN_SIMILARITY = 0.35


# ==================================================
# LOAD DATASET
# ==================================================

def load_documents():
    if not DATASET_PATH.exists():
        raise FileNotFoundError(
            f"PubMedQA dataset not found: {DATASET_PATH}"
        )

    with open(DATASET_PATH, "r", encoding="utf-8") as file:
        data = json.load(file)

    documents = []

    for record_id, record in data.items():
        if not isinstance(record, dict):
            continue

        question = str(record.get("QUESTION", "")).strip()

        contexts = record.get("CONTEXTS", [])

        if isinstance(contexts, list):
            context_text = " ".join(
                str(item).strip()
                for item in contexts
                if item
            )
        else:
            context_text = str(contexts).strip()

        long_answer = str(
            record.get("LONG_ANSWER", "")
        ).strip()

        year = record.get("YEAR", "Unknown")

        if not question:
            continue

        searchable_text = (
            f"Research question: {question}\n"
            f"Research context: {context_text}\n"
            f"Research answer: {long_answer}"
        )

        documents.append({
            "id": str(record_id),
            "question": question,
            "year": str(year),
            "text": searchable_text,
        })

    if not documents:
        raise ValueError(
            "No valid research records were found."
        )

    return documents


# ==================================================
# INITIALIZE THE RAG ENGINE
# ==================================================

print("Loading PubMedQA research dataset...")

documents = load_documents()

print(f"Loaded {len(documents)} research records.")

print("Loading embedding model...")

model = SentenceTransformer(MODEL_NAME)

print("Encoding research records...")

document_texts = [
    document["text"] for document in documents
]

embeddings = model.encode(
    document_texts,
    convert_to_tensor=True,
    normalize_embeddings=True,
    show_progress_bar=True,
)

print("RAG engine ready.")


# ==================================================
# RETRIEVE RELEVANT RESEARCH
# ==================================================

def retrieve_research(
    question,
    top_k=DEFAULT_TOP_K,
    min_similarity=MIN_SIMILARITY,
):
    """
    Retrieve research records matching a question.

    Returns a list of dictionaries compatible with
    the existing app.py, including the 'id' field.
    """

    question = str(question).strip()

    if not question:
        return []

    top_k = max(1, min(int(top_k), MAX_TOP_K))

    query_embedding = model.encode(
        question,
        convert_to_tensor=True,
        normalize_embeddings=True,
    )

    # Embeddings are normalized, so dot product
    # produces cosine similarity scores.
    scores = torch.matmul(
        embeddings,
        query_embedding,
    )

    count = min(top_k, len(documents))

    results = torch.topk(
        scores,
        k=count,
    )

    matches = []

    for score, index in zip(
        results.values.tolist(),
        results.indices.tolist(),
    ):
        similarity = float(score)

        if similarity < min_similarity:
            continue

        document = documents[index]

        # Keep "id" because app.py expects item["id"].
        matches.append({
            "id": document["id"],
            "question": document["question"],
            "year": document["year"],
            "text": document["text"],
            "similarity": round(similarity, 4),
        })

    return matches


# ==================================================
# STANDALONE RETRIEVAL TEST
# ==================================================

if __name__ == "__main__":
    test_questions = [
        "What does research say about hypertension?",
        "What are the effects of diabetes on kidney function?",
        "What evidence is available about antibiotic resistance?",
    ]

    for question in test_questions:
        print("\n" + "=" * 60)
        print("Question:", question)
        print("=" * 60)

        results = retrieve_research(question)

        if not results:
            print("No records met the similarity threshold.")
            continue

        for result in results:
            print("\nRecord ID:", result["id"])
            print("Year:", result["year"])
            print("Similarity:", result["similarity"])
            print("Research question:", result["question"])
# ==================================================

print("Loading PubMedQA research dataset...")

documents = load_documents()

print(f"Loaded {len(documents)} research records.")

print("Loading embedding model...")

model = SentenceTransformer(MODEL_NAME)

print("Encoding research records...")

document_texts = [
    document["text"] for document in documents
]

embeddings = model.encode(
    document_texts,
    convert_to_tensor=True,
    normalize_embeddings=True,
    show_progress_bar=True,
)

print("RAG engine ready.")


# ==================================================
# RETRIEVE RELEVANT RESEARCH
# ==================================================

def retrieve_research(
    question,
    top_k=DEFAULT_TOP_K,
    min_similarity=MIN_SIMILARITY,
):
    """
    Retrieve research records matching a question.

    Returns a list of dictionaries compatible with
    the existing app.py, including the 'id' field.
    """

    question = str(question).strip()

    if not question:
        return []

    top_k = max(1, min(int(top_k), MAX_TOP_K))

    query_embedding = model.encode(
        question,
        convert_to_tensor=True,
        normalize_embeddings=True,
    )

    # Embeddings are normalized, so dot product
    # produces cosine similarity scores.
    scores = torch.matmul(
        embeddings,
        query_embedding,
    )

    count = min(top_k, len(documents))

    results = torch.topk(
        scores,
        k=count,
    )

    matches = []

    for score, index in zip(
        results.values.tolist(),
        results.indices.tolist(),
    ):
        similarity = float(score)

        if similarity < min_similarity:
            continue

        document = documents[index]

        # Keep "id" because app.py expects item["id"].
        matches.append({
            "id": document["id"],
            "question": document["question"],
            "year": document["year"],
            "text": document["text"],
            "similarity": round(similarity, 4),
        })

    return matches


# ==================================================
# STANDALONE RETRIEVAL TEST
# ==================================================

if __name__ == "__main__":
    test_questions = [
        "What does research say about hypertension?",
        "What are the effects of diabetes on kidney function?",
        "What evidence is available about antibiotic resistance?",
    ]

    for question in test_questions:
        print("\n" + "=" * 60)
        print("Question:", question)
        print("=" * 60)

        results = retrieve_research(question)

        if not results:
            print("No records met the similarity threshold.")
            continue

        for result in results:
            print("\nRecord ID:", result["id"])
            print("Year:", result["year"])
            print("Similarity:", result["similarity"])
            print("Research question:", result["question"])


