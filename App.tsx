import React, { useState, useCallback } from 'react';
import type { TripEvent } from './types';
import { generateTripsSummary } from './services/geminiService';
import { Timeline } from './components/Timeline';
import { UploadCloudIcon } from './components/icons/UploadCloudIcon';
import { SparklesIcon } from './components/icons/SparklesIcon';

// This is required because we are loading xlsx from a CDN
declare var XLSX: any;

const App: React.FC = () => {
  const [trips, setTrips] = useState<TripEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState<boolean>(false);
  const [fileName, setFileName] = useState<string | null>(null);

  const assignDrivers = (parsedTrips: Omit<TripEvent, 'driver'>[]): TripEvent[] => {
    const driverCount = 10;
    const drivers = Array.from({ length: driverCount }, (_, i) => `Řidič č.${i + 1}`);
    const driverAvailability: Record<string, Date> = {};
    drivers.forEach(d => {
        driverAvailability[d] = new Date(0); 
    });

    const tripsWithDrivers: TripEvent[] = [];
    const sortedTrips = [...parsedTrips].sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

    for (const trip of sortedTrips) {
        let assignedDriver: string | null = null;
        
        // Najde prvního řidiče, jehož poslední jízda končí před nebo v okamžiku začátku nové jízdy.
        for (const driver of drivers) {
            if (driverAvailability[driver].getTime() <= trip.startDate.getTime()) {
                assignedDriver = driver;
                driverAvailability[driver] = trip.endDate;
                break;
            }
        }
        
        if (!assignedDriver) {
             throw new Error(`Všechny ovladače (${driverCount}) jsou zaneprázdněny pro cestu začínající v ${trip.startDate.toLocaleString('cs-CZ')}. Zkontrolujte data nebo zvažte navýšení počtu řidičů.`);
        }

        tripsWithDrivers.push({ ...trip, driver: assignedDriver });
    }

    return tripsWithDrivers;
  };

  const handleFile = useCallback(async (file: File) => {
    if (!file) return;

    if (!file.name.endsWith('.xlsx')) {
        setError("Prosím, nahrajte platný soubor .xlsx.");
        return;
    }
    
    setIsLoading(true);
    setError(null);
    setTrips(null);
    setSummary(null);
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'array', cellDates: true });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const json: any[] = XLSX.utils.sheet_to_json(worksheet);

        if (json.length === 0) {
          throw new Error("Soubor je prázdný nebo má neočekávaný formát.");
        }
        
        const findHeader = (headers: string[], possibleNames: string[]): string | undefined => {
            for (const name of possibleNames) {
                const header = headers.find(h => h.toLowerCase().trim() === name);
                if(header) return header;
            }
            return undefined;
        }

        const headers = Object.keys(json[0]);
        const startDateHeader = findHeader(headers, ['startdate']);
        const endDateHeader = findHeader(headers, ['enddate']);
        const kmHeader = findHeader(headers, ['km']);
        const fromHeader = findHeader(headers, ['startpoi.address.city']);
        const toHeader = findHeader(headers, ['endpoi.address.city']);
        const carrierHeader = findHeader(headers, ['drivergroupname']);

        if(!startDateHeader || !endDateHeader || !kmHeader || !fromHeader || !toHeader || !carrierHeader) {
             throw new Error("Soubor musí obsahovat sloupce: 'startDate', 'endDate', 'km', 'startPoi.address.city', 'endPoi.address.city', 'driverGroupName'.");
        }

        const parsedTrips: Omit<TripEvent, 'driver'>[] = json
          .map((row, index) => {
            const startDate = row[startDateHeader];
            const endDate = row[endDateHeader];

            if (!(startDate instanceof Date) || isNaN(startDate.getTime()) || !(endDate instanceof Date) || isNaN(endDate.getTime())) {
                console.warn(`Řádek ${index + 2} má neplatná data data a bude přeskočen.`);
                return null;
            }
            if (endDate.getTime() < startDate.getTime()){
                console.warn(`Řádek ${index + 2} má koncové datum dříve než počáteční a bude přeskočen.`);
                return null;
            }

            return {
              id: index,
              startDate: startDate,
              endDate: endDate,
              km: parseFloat(row[kmHeader]) || 0,
              from: row[fromHeader] || 'Neznámé',
              to: row[toHeader] || 'Neznámé',
              carrier: row[carrierHeader] || 'Neznámý',
            };
          })
          .filter((trip): trip is Omit<TripEvent, 'driver'> => trip !== null);
          
        if (parsedTrips.length === 0) {
            throw new Error("Nepodařilo se zpracovat žádné platné jízdy. Zkontrolujte formát dat v souboru.");
        }

        const tripsWithDrivers = assignDrivers(parsedTrips);
        tripsWithDrivers.sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

        setTrips(tripsWithDrivers);
        generateSummary(tripsWithDrivers);
      } catch (err: any) {
        setError(err.message || "Nastala chyba při zpracování souboru.");
        setTrips(null);
      } finally {
        setIsLoading(false);
      }
    };
    reader.readAsArrayBuffer(file);
  }, []);

  const generateSummary = useCallback(async (currentTrips: TripEvent[]) => {
      if (!currentTrips || currentTrips.length === 0) return;
      setIsGeneratingSummary(true);
      setSummary(null);
      try {
        const result = await generateTripsSummary(currentTrips);
        setSummary(result);
      } catch (err: any) {
        setError(err.message || "Nepodařilo se vygenerovat souhrn.");
      } finally {
        setIsGeneratingSummary(false);
      }
  }, []);

  const handleDragOver = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.currentTarget.classList.add('border-blue-400', 'bg-gray-700');
  };

  const handleDragLeave = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.currentTarget.classList.remove('border-blue-400', 'bg-gray-700');
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.currentTarget.classList.remove('border-blue-400', 'bg-gray-700');
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      handleFile(files[0]);
    }
  };
  
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
          handleFile(e.target.files[0]);
      }
  }

  const SummaryDisplay: React.FC<{ summary: string | null; isLoading: boolean }> = ({ summary, isLoading }) => {
      if (isLoading) {
          return (
              <div className="bg-gray-800 p-6 rounded-lg animate-pulse">
                  <div className="h-4 bg-gray-700 rounded w-1/4 mb-4"></div>
                  <div className="space-y-2">
                      <div className="h-4 bg-gray-700 rounded"></div>
                      <div className="h-4 bg-gray-700 rounded w-5/6"></div>
                      <div className="h-4 bg-gray-700 rounded w-3/4"></div>
                  </div>
              </div>
          );
      }

      if (!summary) return null;

      return (
          <div className="bg-gray-800 p-6 rounded-lg border border-gray-700">
              <h2 className="text-2xl font-bold mb-4 flex items-center text-blue-400">
                  <SparklesIcon className="w-6 h-6 mr-2" />
                  Souhrn Jízd
              </h2>
              <div className="prose prose-invert max-w-none text-gray-300" dangerouslySetInnerHTML={{ __html: summary }} />
          </div>
      );
  };
  
  const WelcomeScreen = () => (
      <div className="text-center max-w-2xl mx-auto">
          <h1 className="text-4xl md:text-5xl font-bold text-white mb-4">
              Vizualizátor Časové Osy Jízd
          </h1>
          <p className="text-lg md:text-xl text-gray-300 mb-8">
              Proměňte své XLSX soubory s daty o jízdách v interaktivní časovou osu a získejte automatický souhrn.
          </p>
      </div>
  );


  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 p-4 sm:p-6 lg:p-8">
      <div className="w-full">
        {!trips && !isLoading && <WelcomeScreen />}
        
        <div className="w-full max-w-2xl mx-auto my-8">
            <label
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                htmlFor="file-upload"
                className={`flex flex-col items-center justify-center w-full h-48 border-2 border-gray-600 border-dashed rounded-lg cursor-pointer bg-gray-800 hover:bg-gray-700 transition-all duration-300 ${isLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
                <div className="flex flex-col items-center justify-center pt-5 pb-6">
                    <UploadCloudIcon className="w-10 h-10 mb-3 text-gray-400"/>
                    <p className="mb-2 text-sm text-gray-400">
                        <span className="font-semibold text-blue-400">Klikněte pro nahrání</span> nebo přetáhněte soubor
                    </p>
                    <p className="text-xs text-gray-500">Pouze XLSX soubory</p>
                    {fileName && !error && <p className="text-xs text-green-400 mt-2">{fileName}</p>}
                </div>
                <input id="file-upload" type="file" className="hidden" onChange={handleFileChange} accept=".xlsx" disabled={isLoading} />
            </label>
        </div>

        {isLoading && (
            <div className="text-center">
                <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-400"></div>
                <p className="mt-2">Zpracovávám soubor...</p>
            </div>
        )}

        {error && (
          <div className="bg-red-900 border border-red-600 text-red-200 px-4 py-3 rounded-lg relative max-w-2xl mx-auto" role="alert">
            <strong className="font-bold">Chyba! </strong>
            <span className="block sm:inline">{error}</span>
          </div>
        )}
        
        {trips && (
            <div className="mt-12 w-full">
                <div className="max-w-5xl mx-auto">
                    <SummaryDisplay summary={summary} isLoading={isGeneratingSummary}/>
                </div>
                <h2 className="text-3xl font-bold text-center my-12 text-white">Graf Jízd</h2>
                <Timeline trips={trips} />
            </div>
        )}

      </div>
    </div>
  );
};

export default App;