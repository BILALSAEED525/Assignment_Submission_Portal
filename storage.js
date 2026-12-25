// Reads and writes submissions to a JSON file inside DATA_DIR.
// Both DATA_DIR (and optional DATA_FILE override) can be changed via environment
// variables so containers can mount a volume and tests can use temporary storage.

const fs = require('fs');
const path = require('path');

function getDataDir() {
  return process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.join(__dirname, 'data');
}

function getDataFile() {
  if (process.env.DATA_FILE) {
    return path.resolve(process.env.DATA_FILE);
  }
  return path.join(getDataDir(), 'submissions.json');
}

function readSubmissions() {
  const file = getDataFile();
  if (!fs.existsSync(file)) return [];
  try {
    const content = fs.readFileSync(file, 'utf8');
    return content.trim() ? JSON.parse(content) : [];
  } catch (err) {
    console.error('Could not read submissions file:', err.message);
    return [];
  }
}

function saveSubmission(submission) {
  const file = getDataFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const all = readSubmissions();
  all.push(submission);
  fs.writeFileSync(file, JSON.stringify(all, null, 2));
  return submission;
}

module.exports = { readSubmissions, saveSubmission, getDataDir, getDataFile };
