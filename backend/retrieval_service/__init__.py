# Retrieval Service - Multimodal Knowledge Graph Builder
"""
A service that watches directories, ingests multimodal data (images, text, PDF,
audio, documents, web pages), embeds them using CLIP for cross-modal matching,
stores vectors in a custom Qdrant instance (with explainability), metadata in
MongoDB, and builds similarity graphs across all modalities.
"""
