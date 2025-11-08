import { appendParametersToUrl } from "./appendParametersToUrl";
import { addCookieToHeaders } from "./addCookieToHeaders";
import { ICookies } from "../api/interfaces/cookies";

import tls from "tls";
import axios, { AxiosResponse } from "axios";
import { exec } from "child_process";

// Filter out noise headers
const NOISE_HEADERS = [
  'content-type', 'content-length', 'accept', 'accept-language', 
  'accept-encoding', 'connection', 'cache-control', 'pragma',
  'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest', 'sec-ch-ua',
  'sec-ch-ua-mobile', 'sec-ch-ua-platform', 'upgrade-insecure-requests'
];

const filterHeaders = (headers: any) => {
  const filtered: any = {};
  for (const [key, value] of Object.entries(headers)) {
    const lowerKey = key.toLowerCase();
    // Keep cookies, authorization, and user-agent (important for API understanding)
    // Filter out noise headers
    if (lowerKey === 'cookie' || lowerKey === 'authorization' || lowerKey === 'user-agent') {
      filtered[key] = value;
    } else if (!NOISE_HEADERS.some(noise => lowerKey === noise || lowerKey.startsWith('x-'))) {
      filtered[key] = value;
    }
  }
  return filtered;
};

// Request interceptor for logging
const logRequest = (method: string, url: string, headers: any, body?: any) => {
  const filteredHeaders = filterHeaders(headers);
  const hasRelevantHeaders = Object.keys(filteredHeaders).length > 0;
  
  console.log("\n" + "─".repeat(80));
  console.log(`➤ ${method.toUpperCase()} ${url}`);
  
  if (hasRelevantHeaders) {
    console.log(`  Headers:`, filteredHeaders);
  }
  
  if (body) {
    // Only print body if it's small or show first part
    const bodyStr = JSON.stringify(body, null, 2);
    if (bodyStr.length > 300) {
      console.log(`  Body:`, bodyStr.substring(0, 300) + "... [truncated]");
    } else {
      console.log(`  Body:`, body);
    }
  }
  console.log("─".repeat(80) + "\n");
};

const logResponse = (method: string, url: string, status: number, headers: any, body?: any) => {
  const filteredHeaders = filterHeaders(headers);
  const hasRelevantHeaders = Object.keys(filteredHeaders).length > 0;
  
  const statusColor = status >= 200 && status < 300 ? '✓' : '✗';
  
  console.log("─".repeat(80));
  console.log(`${statusColor} ${method.toUpperCase()} ${url}`);
  console.log(`  Status: ${status}`);
  
  if (hasRelevantHeaders) {
    console.log(`  Headers:`, filteredHeaders);
  }
  
  if (body) {
    try {
      const parsedBody = typeof body === 'string' ? JSON.parse(body) : body;
      const bodyStr = JSON.stringify(parsedBody, null, 2);
      
      // Show summary for large responses
      if (bodyStr.length > 500) {
        console.log(`  Response: ${bodyStr.substring(0, 500)}... [truncated - ${bodyStr.length} chars total]`);
      } else {
        console.log(`  Response:`, parsedBody);
      }
    } catch (e) {
      const bodyStr = String(body);
      if (bodyStr.length > 200) {
        console.log(`  Response: ${bodyStr.substring(0, 200)}... [truncated]`);
      } else {
        console.log(`  Response:`, body);
      }
    }
  }
  console.log("─".repeat(80) + "\n");
};

export async function getRequest(
  url: string,
  options: Record<string, string>,
  headers: Record<string, string> = {},
  cookies: ICookies = {},
): Promise<Response> {
  url = appendParametersToUrl(url, options);
  headers = addCookieToHeaders(headers, cookies);

  // Log request
  logRequest("GET", url, headers);

  const response = await fetch(url, {
    method: "GET",
    headers: headers,
  });

  // Log response
  const responseHeaders: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    responseHeaders[key] = value;
  });
  
  // Clone response to read body without consuming it
  const clonedResponse = response.clone();
  try {
    const body = await clonedResponse.json();
    logResponse("GET", url, response.status, responseHeaders, body);
  } catch (e) {
    logResponse("GET", url, response.status, responseHeaders);
  }

  return response;
}

export async function getRequestBypass(
  url: string,
  options: Record<string, string>,
  headers: Record<string, string> = {},
  cookies: ICookies = {},
): Promise<{
  headers: AxiosResponse["headers"];
  data: AxiosResponse["data"];
}> {
  if (!headers["User-Agent"] && process.env.MIGROS_API_WRAPPER_USERAGENT) {
    headers["User-Agent"] = process.env.MIGROS_API_WRAPPER_USERAGENT;
  }

  if (process.env.MIGROS_API_WRAPPER_USECURL) {
    console.warn("Using curl to bypass cloudflare protection.");
    return getRequestBypassStrong(url, options, headers, cookies);
  }

  url = appendParametersToUrl(url, options);
  headers = addCookieToHeaders(headers, cookies);

  // Log request
  logRequest("GET", url, headers);

  const previousMinVersion = tls.DEFAULT_MIN_VERSION;

  tls.DEFAULT_MIN_VERSION = "TLSv1.3";

  const response = await axios(url, {
    method: "GET",
    headers: headers,
  });

  tls.DEFAULT_MIN_VERSION = previousMinVersion;

  // Log response
  logResponse("GET", url, response.status, response.headers, response.data);

  return response;
}

const execPromise = (cmd: string) => {
  return new Promise(function (resolve, reject) {
    exec(cmd, function (err: any, stdout: any) {
      if (err) return reject(err);

      resolve(stdout);
    });
  });
};

export async function getRequestBypassStrong(
  url: string,
  options: Record<string, string>,
  headers: Record<string, string> = {},
  cookies: ICookies = {},
): Promise<{
  headers: AxiosResponse["headers"];
  data: AxiosResponse["data"];
}> {
  url = appendParametersToUrl(url, options);
  headers = addCookieToHeaders(headers, cookies);

  // Log request
  logRequest("GET (curl)", url, headers);

  const response = (await execPromise(
    `curl -v --tlsv1.3 ${url} ${Object.keys(headers)
      .map((key) => `-H "${key}: ${headers[key]}"`)
      .join(" ")} -D -`,
  )) as string;

  const [headersString, data] = response.split("\r\n\r\n");
  const headersArray = headersString.split("\r\n").slice(1);
  const headersObject: Record<string, string> = {};
  headersArray.forEach((header) => {
    const [key, value] = header.split(": ");
    headersObject[key] = value;
  });

  // Log response
  const parsedData = JSON.parse(data);
  const status = parseInt(headersArray[0]?.split(" ")[1] || "200");
  logResponse("GET (curl)", url, status, headersObject, parsedData);

  return {
    headers: headersObject,
    data: parsedData,
  };
}

export async function postRequest(
  url: string,
  body: Record<string, any> | null,
  options: Record<string, string>,
  headers: Record<string, string> = {},
  cookies: ICookies = {},
): Promise<Response> {
  url = appendParametersToUrl(url, options);
  headers = addCookieToHeaders(headers, cookies);

  // Log request
  logRequest("POST", url, headers, body);

  const response = await fetch(url, {
    method: "POST",
    body: JSON.stringify(body) || undefined,
    headers: headers,
  });

  // Log response
  const responseHeaders: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    responseHeaders[key] = value;
  });
  
  // Clone response to read body without consuming it
  const clonedResponse = response.clone();
  try {
    const responseBody = await clonedResponse.json();
    logResponse("POST", url, response.status, responseHeaders, responseBody);
  } catch (e) {
    logResponse("POST", url, response.status, responseHeaders);
  }

  return response;
}
