// This helper sends consistent JSON responses from every route.
// Success shape: { success: true, data } | Error shape: { success: false, message }

/*
Easy Logic Example (Step by Step):
// Step 1: sendSuccess(res, data, statusCode = 200)
//         -> res.status(statusCode).json({ success: true, data: data })
// Step 2: sendError(res, message, statusCode = 400)
//         -> res.status(statusCode).json({ success: false, message: message })
// Step 3: Export both functions so all routes use the same format
*/
