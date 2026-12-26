import hashlib
from typing import Dict, List, Tuple
import numpy as np

try:
    import faiss  # type: ignore
    from sentence_transformers import SentenceTransformer  # type: ignore
except ImportError:
    faiss = None
    SentenceTransformer = None


class VectorSearchService:
    """
    Optional FAISS + HuggingFace SentenceTransformer document retrieval service.
    Falls back to lightweight deterministic hashed n-gram cosine similarity when
    optional ML packages are not installed.
    """

    def __init__(self) -> None:
        self._model = None
        self._documents: List[Dict[str, str]] = []
        self._vectors: List[np.ndarray] = []
        self._faiss_index = None

    def _embed_text(self, text: str) -> np.ndarray:
        if SentenceTransformer is not None:
            if self._model is None:
                self._model = SentenceTransformer("all-MiniLM-L6-v2")
            vec = self._model.encode([text], normalize_embeddings=True)[0]
            return np.asarray(vec, dtype=np.float32)

        # Lightweight deterministic bag-of-words/trigram hashing fallback (dim=256)
        dim = 256
        vec = np.zeros(dim, dtype=np.float32)
        tokens = text.lower().split()
        for tok in tokens:
            digest = int(hashlib.md5(tok.encode("utf-8")).hexdigest(), 16)
            vec[digest % dim] += 1.0
        norm = np.linalg.norm(vec)
        if norm > 0:
            vec /= norm
        return vec

    def index_document(self, doc_id: str, title: str, text: str) -> None:
        if not text.strip():
            return
        vec = self._embed_text(text[:4000])
        self._documents.append({"doc_id": doc_id, "title": title, "snippet": text[:300]})
        self._vectors.append(vec)
        if faiss is not None:
            if self._faiss_index is None:
                self._faiss_index = faiss.IndexFlatIP(len(vec))
            self._faiss_index.add(np.expand_dims(vec, axis=0))

    def search(self, query: str, top_k: int = 3) -> List[Tuple[Dict[str, str], float]]:
        if not self._documents:
            return []
        q_vec = self._embed_text(query)
        k = min(top_k, len(self._documents))
        if faiss is not None and self._faiss_index is not None:
            scores, indices = self._faiss_index.search(np.expand_dims(q_vec, axis=0), k)
            results = []
            for idx, score in zip(indices[0], scores[0]):
                if 0 <= idx < len(self._documents):
                    results.append((self._documents[idx], float(score)))
            return results

        # NumPy cosine similarity fallback
        mat = np.vstack(self._vectors)
        scores = mat @ q_vec
        top_indices = np.argsort(scores)[::-1][:k]
        return [(self._documents[int(i)], float(scores[int(i)])) for i in top_indices]


vector_service = VectorSearchService()
