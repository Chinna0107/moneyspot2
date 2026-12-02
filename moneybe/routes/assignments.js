const express = require('express')
const router = express.Router()
const pool = require('../db')
const { authMiddleware, requireRole } = require('../middleware/auth')

// ==========================================
// SUPERADMIN ROUTES
// ==========================================

// Create new assignment
router.post('/', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { title, description, time_limit_minutes, assigned_to, questions } = req.body

    const assignmentRes = await client.query(
      `INSERT INTO assignments (title, description, time_limit_minutes, assigned_to, is_active)
       VALUES ($1, $2, $3, $4, TRUE) RETURNING *`,
      [title, description, time_limit_minutes, assigned_to || []]
    )
    const assignment = assignmentRes.rows[0]

    for (let q of questions) {
      await client.query(
        `INSERT INTO assignment_questions (assignment_id, question_text, options, correct_option_index, marks)
         VALUES ($1, $2, $3, $4, $5)`,
        [assignment.id, q.question_text, JSON.stringify(q.options), q.correct_option_index, q.marks || 1]
      )
    }

    await client.query('COMMIT')
    res.status(201).json(assignment)
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('Error creating assignment:', err)
    res.status(500).json({ error: err.message })
  } finally {
    client.release()
  }
})

// Update assignment
router.put('/:id', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { title, description, time_limit_minutes, assigned_to, questions, is_active } = req.body
    const assignmentId = req.params.id

    await client.query(
      `UPDATE assignments SET title=$1, description=$2, time_limit_minutes=$3, assigned_to=$4, is_active=$5 WHERE id=$6`,
      [title, description, time_limit_minutes, assigned_to || [], is_active !== false, assignmentId]
    )

    // Instead of deleting all, we can upsert or delete missing ones
    const incomingIds = questions.map(q => q.id).filter(id => id);
    if (incomingIds.length > 0) {
      await client.query(
        `DELETE FROM assignment_questions WHERE assignment_id=$1 AND id != ALL($2::uuid[])`,
        [assignmentId, incomingIds]
      )
    } else {
      await client.query(`DELETE FROM assignment_questions WHERE assignment_id=$1`, [assignmentId])
    }

    // Insert or update new questions
    for (let q of questions) {
      if (q.id) {
        await client.query(
          `UPDATE assignment_questions SET question_text=$1, options=$2, correct_option_index=$3, marks=$4 WHERE id=$5 AND assignment_id=$6`,
          [q.question_text, JSON.stringify(q.options), q.correct_option_index, q.marks || 1, q.id, assignmentId]
        )
      } else {
        await client.query(
          `INSERT INTO assignment_questions (assignment_id, question_text, options, correct_option_index, marks)
           VALUES ($1, $2, $3, $4, $5)`,
          [assignmentId, q.question_text, JSON.stringify(q.options), q.correct_option_index, q.marks || 1]
        )
      }
    }

    await client.query('COMMIT')
    res.json({ success: true })
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('Error updating assignment:', err)
    res.status(500).json({ error: err.message })
  } finally {
    client.release()
  }
})

// Delete assignment
router.delete('/:id', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    await pool.query(`DELETE FROM assignments WHERE id=$1`, [req.params.id])
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Get all assignments with results count
router.get('/all', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const q = `
      SELECT a.*, 
             (SELECT COUNT(*) FROM assignment_questions aq WHERE aq.assignment_id = a.id) as question_count,
             (SELECT COUNT(*) FROM assignment_results ar WHERE ar.assignment_id = a.id) as completions
      FROM assignments a
      ORDER BY a.created_at DESC
    `
    const { rows } = await pool.query(q)
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Get single assignment with questions (for editing)
router.get('/:id/edit', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const aRes = await pool.query(`SELECT * FROM assignments WHERE id=$1`, [req.params.id])
    if (aRes.rows.length === 0) return res.status(404).json({ error: 'Not found' })
    
    const qRes = await pool.query(`SELECT * FROM assignment_questions WHERE assignment_id=$1`, [req.params.id])
    
    res.json({
      ...aRes.rows[0],
      questions: qRes.rows
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Get results for an assignment
router.get('/:id/results', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const q = `
      SELECT ar.*, u.name as employee_name, u.email as employee_email, u.branch
      FROM assignment_results ar
      JOIN users u ON ar.employee_id = u.id
      WHERE ar.assignment_id = $1
      ORDER BY ar.score DESC, ar.submitted_at ASC
    `
    const { rows: results } = await pool.query(q, [req.params.id])
    
    // Also fetch the questions so frontend can display answers
    const { rows: questions } = await pool.query(`SELECT id, question_text, options, correct_option_index, marks FROM assignment_questions WHERE assignment_id=$1`, [req.params.id])

    res.json({ results, questions })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Get employee list for assignment selection
router.get('/employees', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const { rows } = await pool.query(`SELECT id, name, email, branch FROM users WHERE is_employee=TRUE AND is_active=TRUE ORDER BY name ASC`)
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ==========================================
// EMPLOYEE ROUTES
// ==========================================

// Get pending assignments for the logged-in employee
router.get('/pending', authMiddleware, requireRole('is_employee'), async (req, res) => {
  try {
    const employee_id = req.user.id
    const q = `
      SELECT a.id, a.title, a.description, a.time_limit_minutes, a.created_at,
             (SELECT COUNT(*) FROM assignment_questions aq WHERE aq.assignment_id = a.id) as total_questions
      FROM assignments a
      WHERE a.is_active = TRUE 
        AND $1 = ANY(a.assigned_to)
        AND NOT EXISTS (
          SELECT 1 FROM assignment_results ar 
          WHERE ar.assignment_id = a.id AND ar.employee_id = $1
        )
      ORDER BY a.created_at DESC
    `
    const { rows } = await pool.query(q, [employee_id])
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Get completed assignments (results) for the logged-in employee
router.get('/completed', authMiddleware, requireRole('is_employee'), async (req, res) => {
  try {
    const employee_id = req.user.id
    const q = `
      SELECT ar.score, ar.total_questions, ar.total_marks, ar.cheated, ar.submitted_at,
             a.id AS assignment_id, a.title, a.time_limit_minutes
      FROM assignment_results ar
      JOIN assignments a ON ar.assignment_id = a.id
      WHERE ar.employee_id = $1
      ORDER BY ar.submitted_at DESC
    `
    const { rows } = await pool.query(q, [employee_id])
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Get my detailed assignment result
router.get('/:id/my-result', authMiddleware, requireRole('is_employee'), async (req, res) => {
  try {
    const assignment_id = req.params.id
    const employee_id = req.user.id

    // Fetch result
    const resultQuery = `
      SELECT ar.score, ar.total_questions, ar.total_marks, ar.cheated, ar.submitted_at, ar.answers,
             a.title, a.description
      FROM assignment_results ar
      JOIN assignments a ON ar.assignment_id = a.id
      WHERE ar.assignment_id = $1 AND ar.employee_id = $2
    `
    const { rows: results } = await pool.query(resultQuery, [assignment_id, employee_id])
    if (results.length === 0) return res.status(404).json({ error: 'Result not found' })

    const result = results[0]

    // Fetch questions with correct answers and marks
    const questionsQuery = `
      SELECT id, question_text, options, correct_option_index, marks 
      FROM assignment_questions 
      WHERE assignment_id = $1
    `
    const { rows: questions } = await pool.query(questionsQuery, [assignment_id])

    res.json({ result, questions })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Fetch quiz questions (without correct answers)
router.get('/:id/take', authMiddleware, requireRole('is_employee'), async (req, res) => {
  try {
    const assignment_id = req.params.id
    const employee_id = req.user.id
    
    // Validate if assigned and not already completed
    const checkAssignment = await pool.query(
      `SELECT id, time_limit_minutes FROM assignments WHERE id=$1 AND is_active=TRUE AND $2 = ANY(assigned_to)`,
      [assignment_id, employee_id]
    )
    if (checkAssignment.rows.length === 0) return res.status(403).json({ error: 'Assignment not found or not assigned to you' })
    
    const checkResult = await pool.query(`SELECT id FROM assignment_results WHERE assignment_id=$1 AND employee_id=$2`, [assignment_id, employee_id])
    if (checkResult.rows.length > 0) return res.status(400).json({ error: 'You have already completed this assignment' })

    const q = `SELECT id, question_text, options FROM assignment_questions WHERE assignment_id=$1`
    const { rows } = await pool.query(q, [assignment_id])
    
    res.json({
      assignment: checkAssignment.rows[0],
      questions: rows
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Submit answers
router.post('/:id/submit', authMiddleware, requireRole('is_employee'), async (req, res) => {
  try {
    const assignment_id = req.params.id
    const employee_id = req.user.id
    const { answers, cheated } = req.body // answers: { [question_id]: selected_index }

    // Check if already submitted
    const checkResult = await pool.query(`SELECT id FROM assignment_results WHERE assignment_id=$1 AND employee_id=$2`, [assignment_id, employee_id])
    if (checkResult.rows.length > 0) return res.status(400).json({ error: 'Already completed' })

    // Fetch correct answers and marks
    const { rows: questions } = await pool.query(`SELECT id, correct_option_index, marks FROM assignment_questions WHERE assignment_id=$1`, [assignment_id])
    
    let score = 0
    let total_marks = 0
    questions.forEach(q => {
      const qMarks = q.marks || 1
      total_marks += qMarks
      if (answers[q.id] === q.correct_option_index) {
        score += qMarks
      }
    })

    const resultRes = await pool.query(
      `INSERT INTO assignment_results (assignment_id, employee_id, score, total_questions, cheated, answers, total_marks)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [assignment_id, employee_id, score, questions.length, cheated || false, answers, total_marks]
    )

    res.json({ score, total: questions.length, total_marks, cheated: cheated || false })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
