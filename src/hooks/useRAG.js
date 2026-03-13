import { useState } from 'react';
import { GoogleGenerativeAI } from '@google/generative-ai';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';

// Configure PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

export const useRAG = () => {
    const [embeddings, setEmbeddings] = useState([]);
    const [isProcessing, setIsProcessing] = useState(false);

    // Using the exact model names from your API's supported list
    const CHAT_MODEL = "gemini-flash-latest";
    const EMBEDDING_MODEL = "gemini-embedding-001"; // Fixed: Added 'gemini-' prefix

    const extractTextFromFile = async (file) => {
        const extension = file.name.split('.').pop().toLowerCase();

        if (extension === 'txt') {
            return await file.text();
        }

        if (extension === 'pdf') {
            const arrayBuffer = await file.arrayBuffer();
            const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
            let fullText = "";
            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const textContent = await page.getTextContent();
                fullText += textContent.items.map(item => item.str).join(" ") + "\n";
            }
            return fullText;
        }

        if (extension === 'xlsx' || extension === 'xls' || extension === 'csv') {
            const data = await file.arrayBuffer();
            const workbook = XLSX.read(data);
            let fullText = "";
            workbook.SheetNames.forEach(sheetName => {
                const sheet = workbook.Sheets[sheetName];
                fullText += XLSX.utils.sheet_to_txt(sheet) + "\n";
            });
            return fullText;
        }

        if (['jpg', 'jpeg', 'png', 'webp'].includes(extension)) {
            return new Promise((resolve) => {
                const reader = new FileReader();
                reader.onload = (e) => resolve(`IMAGE_DATA:${e.target.result}`);
                reader.readAsDataURL(file);
            });
        }

        return "Unsupported format";
    };

    const processText = async (file, apiKey) => {
        if (!apiKey) throw new Error("API Key missing");
        setIsProcessing(true);
        try {
            let text = await extractTextFromFile(file);
            const genAI = new GoogleGenerativeAI(apiKey);
            const model = genAI.getGenerativeModel({ model: CHAT_MODEL });

            let summaryResult;
            try {
                if (text.startsWith('IMAGE_DATA:')) {
                    const base64Data = text.split(',')[1];
                    summaryResult = await model.generateContent([
                        "Describe this image and extract any text for indexing.",
                        { inlineData: { data: base64Data, mimeType: file.type } }
                    ]);
                } else {
                    summaryResult = await model.generateContent(`Summarize this in 3 sentences:\n\n${text.substring(0, 8000)}`);
                }
            } catch (e) {
                console.error("Summary failed", e);
                summaryResult = { response: { text: () => "Summary unavailable, but indexing for chat is complete." } };
            }

            const fileSummary = summaryResult.response.text();

            const embeddingModel = genAI.getGenerativeModel({ model: EMBEDDING_MODEL });
            const textChunks = text.startsWith('IMAGE_DATA:') ? [fileSummary] : (text.match(/.{1,1000}/g) || []);
            const newEmbeddings = [];

            for (const chunk of textChunks) {
                try {
                    const result = await embeddingModel.embedContent(chunk);
                    if (result && result.embedding && result.embedding.values) {
                        newEmbeddings.push({
                            chunk,
                            embedding: result.embedding.values,
                            source: file.name
                        });
                    }
                } catch (e) {
                    console.error("Embedding chunk failed:", e);
                }
            }

            if (newEmbeddings.length === 0) {
                throw new Error("Could not generate embeddings. Please check if the model 'gemini-embedding-001' is active for your key.");
            }

            setEmbeddings(prev => [...prev, ...newEmbeddings]);
            return fileSummary;
        } catch (error) {
            console.error("RAG processing error:", error);
            throw error;
        } finally {
            setIsProcessing(false);
        }
    };

    const cosineSimilarity = (vecA, vecB) => {
        const dotProduct = vecA.reduce((sum, a, i) => sum + a * vecB[i], 0);
        const magA = Math.sqrt(vecA.reduce((sum, a) => sum + a * a, 0));
        const magB = Math.sqrt(vecB.reduce((sum, b) => sum + b * b, 0));
        return (magA === 0 || magB === 0) ? 0 : dotProduct / (magA * magB);
    };

    const findRelevantContext = async (query, apiKey) => {
        if (embeddings.length === 0) return "";

        try {
            const genAI = new GoogleGenerativeAI(apiKey);
            const model = genAI.getGenerativeModel({ model: EMBEDDING_MODEL });
            const result = await model.embedContent(query);
            const queryEmbedding = result.embedding.values;

            const scored = embeddings.map(item => ({
                chunk: item.chunk,
                score: cosineSimilarity(queryEmbedding, item.embedding),
                source: item.source
            }));

            scored.sort((a, b) => b.score - a.score);
            return scored.slice(0, 5).map(s => `[Source: ${s.source}]\n${s.chunk}`).join("\n\n");
        } catch (e) {
            console.error("Context search failed", e);
            return "";
        }
    };

    const askQuestion = async (query, apiKey) => {
        const context = await findRelevantContext(query, apiKey);
        const genAI = new GoogleGenerativeAI(apiKey);
        const model = genAI.getGenerativeModel({ model: CHAT_MODEL });

        const prompt = `Always respond in the same language as the user.
    Use the following context to answer the question. 
    
    CONTEXT:
    ${context || "No context found in files."}
    
    QUESTION:
    ${query}`;

        const result = await model.generateContent(prompt);
        return result.response.text();
    };

    const removeFileFromIndex = (fileName) => {
        setEmbeddings(prev => prev.filter(e => e.source !== fileName));
    };

    return { processText, askQuestion, isProcessing, hasContext: embeddings.length > 0, removeFileFromIndex };
};
