import { GoogleGenAI } from "@google/genai";
import type { TripEvent } from '../types';

export const generateTripsSummary = async (trips: TripEvent[]): Promise<string> => {
  if (!process.env.API_KEY) {
    throw new Error("API klíč pro Gemini není nastaven.");
  }
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

  const formattedTrips = trips.map(trip => 
    `- Řidič: ${trip.driver}, Trasa: ${trip.from} -> ${trip.to}, Vzdálenost: ${trip.km} km, Čas: ${trip.startDate.toLocaleString('cs-CZ')} - ${trip.endDate.toLocaleString('cs-CZ')}`
  ).join('\n');

  const prompt = `
  Na základě následujících údajů o jízdách vytvořte souhrn ve formátu HTML.
  Použijte tagy jako <h2> pro nadpisy, <ul> a <li> pro seznamy a <strong> pro zdůraznění. Nepoužívejte <html>, <head>, nebo <body> tagy.
  Souhrn by měl zdůraznit klíčové poznatky, jako jsou nejčastější trasy, celkový počet jízd, celková ujetá vzdálenost a případné zajímavé vzorce v aktivitě řidičů.
  Odpovězte v češtině.

  Data o jízdách:
  ${formattedTrips}
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });
    return response.text.replace(/```html|```/g, '').trim();
  } catch (error) {
    console.error("Chyba při volání Gemini API:", error);
    throw new Error("Nepodařilo se vygenerovat souhrn. Zkuste to prosím znovu.");
  }
};