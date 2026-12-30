import express from 'express'
import * as dotenv from 'dotenv'
import cors from 'cors'
import OpenAI from 'openai'

dotenv.config()

const openai = new OpenAI()
const model = process.env.OPENAI_MODEL || 'gpt-6-luna'
const app = express()

app.use(cors())
app.use(express.json())

app.get('/', (req, res) => {
  res.status(200).send({ message: 'Hello from CodeX!' })
})

app.post('/', async (req, res) => {
  const prompt = req.body?.prompt
  if (typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).send('A prompt is required.')
  }

  try {
    const response = await openai.responses.create({
      model,
      input: prompt,
      max_output_tokens: 3000,
      store: false
    })
    const reply = response.output_text
    if (!reply?.trim()) {
      return res.status(502).send('The provider returned no text.')
    }
    res.status(200).send({ bot: reply })
  } catch {
    console.error('OpenAI request failed')
    res.status(500).send('Something went wrong')
  }
})

const server = app.listen(Number(process.env.PORT ?? 5000), () => {
  console.log(`AI server started on http://localhost:${server.address().port}`)
})
