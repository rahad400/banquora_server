// This helper sends consistent JSON responses from every route.
// Success shape: { success: true, data }
// Error shape:   { success: false, message }

// Step 1: Send a success response with data
export function sendSuccess(res, data, statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    data: data,
  });
}

// Step 2: Send an error response with a clear message
export function sendError(res, message, statusCode = 400) {
  return res.status(statusCode).json({
    success: false,
    message: message,
  });
}
