# How to Run and Test the Mata Intelligence API

## Prerequisites

1. Node.js (v18 or higher recommended)
2. OpenAI API key
3. Supabase credentials (already configured in `.env`)

## Step 1: Install Dependencies

If you haven't already installed dependencies:

```bash
npm install
```

## Step 2: Verify Environment Variables

Make sure your `.env` file has all required variables:

```bash
cat .env
```

You should see:
- `SUPABASE_URL` ✅ (already set)
- `SUPABASE_ANON_KEY` ✅ (already set)
- `OPENAI_API_KEY` ⚠️ (you need to add this)
- `PORT` ✅ (optional, defaults to 3000)

**Important:** Add your OpenAI API key to the `.env` file:
```
OPENAI_API_KEY=sk-your-actual-openai-api-key-here
```

## Step 3: Run the Development Server

Start the server in development mode (with auto-reload):

```bash
npm run start:dev
```

You should see output like:
```
[Nest] Starting Nest application...
Application is running on: http://localhost:3000
```

## Step 4: Test the API

### Test 1: Health Check

First, verify the server is running:

```bash
curl http://localhost:3000/conversation/health
```

Expected response:
```json
{"status":"ok","service":"mata-intelligence"}
```

### Test 2: Simple Chat Message

Test the conversation endpoint with a simple message:

```bash
curl -X POST http://localhost:3000/conversation/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Hello, can you help me manage lots?"}'
```

### Test 3: Add a Lot

```bash
curl -X POST http://localhost:3000/conversation/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Add lot A1 with area 100 m²"}'
```

### Test 4: Add Vendor to Lot

```bash
curl -X POST http://localhost:3000/conversation/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Add vendor ABC Company to lot A1 with price 50000"}'
```

### Test 5: Mark Lots as Unavailable

```bash
curl -X POST http://localhost:3000/conversation/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Mark lots A1, A2, and A3 as unavailable"}'
```

### Test 6: Conversation with History

```bash
curl -X POST http://localhost:3000/conversation/chat \
  -H "Content-Type: application/json" \
  -d '{
    "messages": [
      {"role": "user", "content": "Add lot B5 with area 200 m²"},
      {"role": "assistant", "content": "I added lot B5"},
      {"role": "user", "content": "Now add vendor XYZ to that lot with price 75000"}
    ]
  }'
```

## Using Postman or Similar Tools

If you prefer a GUI tool:

1. **Method:** POST
2. **URL:** `http://localhost:3000/conversation/chat`
3. **Headers:**
   - `Content-Type: application/json`
4. **Body (raw JSON):**
   ```json
   {
     "message": "Add vendor Test Vendor to lot C1 with price 60000"
   }
   ```

## Using JavaScript/TypeScript

```javascript
const response = await fetch('http://localhost:3000/conversation/chat', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    message: 'Add lot D1 with area 150 m² and comments "Great location"'
  })
});

const data = await response.json();
console.log(data.response);
```

## Troubleshooting

### Error: "Missing OPENAI_API_KEY"
- Make sure you've added your OpenAI API key to the `.env` file
- Restart the server after updating `.env`

### Error: "Missing Supabase configuration"
- Verify your `.env` file has `SUPABASE_URL` and `SUPABASE_ANON_KEY`
- Check that the values are correct (no extra spaces or quotes)

### Port Already in Use
- Change the `PORT` in `.env` to a different port (e.g., 3001)
- Or kill the process using port 3000:
  ```bash
  lsof -ti:3000 | xargs kill
  ```

### Module Not Found Errors
- Run `npm install` again
- Delete `node_modules` and `package-lock.json`, then run `npm install`

## Production Build

To build for production:

```bash
npm run build
npm run start:prod
```

## Example Test Script

Create a file `test-api.sh`:

```bash
#!/bin/bash

BASE_URL="http://localhost:3000"

echo "Testing Health Endpoint..."
curl $BASE_URL/conversation/health
echo -e "\n\n"

echo "Testing Chat - Add Lot..."
curl -X POST $BASE_URL/conversation/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Add lot TEST1 with area 50 m²"}'
echo -e "\n\n"

echo "Testing Chat - Add Vendor..."
curl -X POST $BASE_URL/conversation/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Add vendor TestVendor to lot TEST1 with price 25000"}'
echo -e "\n\n"
```

Make it executable and run:
```bash
chmod +x test-api.sh
./test-api.sh
```

