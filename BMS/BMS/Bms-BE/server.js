const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const http = require('http');
const WebSocket = require('ws');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Middleware
app.use(cors());
app.use(express.json());

// In-memory mock database
const shows = {};
const seats = {};
const bookings = {};

// WebSocket connections tracker
const showSubscribers = {}; // { showId: Set<ws> }

// Broadcast seat updates to all connected clients for a show
function broadcastSeatUpdate(showId) {
  const subscribers = showSubscribers[showId];
  if (!subscribers) return;

  const seatsArray = [];
  for (const seatId in seats) {
    const seat = seats[seatId];
    if (seat.show_id === showId) {
      seatsArray.push({
        id: seat.id,
        showId: seat.show_id,
        seatNumber: seat.seat_number,
        status: seat.status,
        heldBy: seat.held_by || undefined,
        heldAt: seat.held_at ? seat.held_at : undefined
      });
    }
  }

  const message = JSON.stringify({
    type: 'SEATS_UPDATE',
    seats: seatsArray
  });

  subscribers.forEach((ws) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(message);
    }
  });
}

// Initialize database with mock data
function initDB() {
  console.log('Using in-memory mock database');
  
  // Start cleanup interval for expired holds - runs every 1 second for immediate updates
  setInterval(() => {
    try {
      const thirtySecondsAgo = Date.now() - 30 * 1000;
      const changedShows = new Set();
      
      for (const seatId in seats) {
        const seat = seats[seatId];
        if (seat.status === 'HELD' && seat.held_at && seat.held_at < thirtySecondsAgo) {
          seat.status = 'AVAILABLE';
          seat.held_by = null;
          seat.held_at = null;
          changedShows.add(seat.show_id);
          console.log(`Released expired hold on seat ${seat.seat_number}`);
        }
      }
      
      // Broadcast updates for affected shows
      changedShows.forEach((showId) => {
        broadcastSeatUpdate(showId);
      });
    } catch (err) {
      console.error('Error cleaning up expired holds:', err);
    }
  }, 1000); // Check every 1 second for real-time updates
  
  console.log('Mock database initialized');
}

initDB();

// Routes
app.post('/api/seed', (req, res) => {
  try {
    const showId = uuidv4();
    const movieName = 'Sample Movie';

    // Create show
    shows[showId] = {
      id: showId,
      movie_name: movieName,
      created_at: new Date()
    };

    // Create 30 seats
    const seatArray = [];
    for (let i = 1; i <= 30; i++) {
      const seatId = `${showId}-seat-${i}`;
      const seatNumber = `A${i}`;
      
      seats[seatId] = {
        id: seatId,
        show_id: showId,
        seat_number: seatNumber,
        status: 'AVAILABLE',
        held_by: null,
        held_at: null,
        booked_at: null
      };
      
      seatArray.push({
        id: seatId,
        showId: showId,
        seatNumber,
        status: 'AVAILABLE'
      });
    }

    res.json({ showId, movieName, seats: seatArray });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to seed show' });
  }
});

app.get('/api/show/:showId', (req, res) => {
  try {
    const { showId } = req.params;

    // Check if show exists
    if (!shows[showId]) {
      return res.status(404).json({ error: 'Show not found' });
    }

    // Get seats
    const seatArray = [];
    for (const seatId in seats) {
      const seat = seats[seatId];
      if (seat.show_id === showId) {
        seatArray.push({
          id: seat.id,
          showId: seat.show_id,
          seatNumber: seat.seat_number,
          status: seat.status,
          heldBy: seat.held_by || undefined,
          heldAt: seat.held_at ? new Date(seat.held_at).getTime() : undefined
        });
      }
    }

    res.json(seatArray);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to get show' });
  }
});

app.post('/api/checkout', (req, res) => {
  try {
    const { showId, seatNumber, userName } = req.body;

    // Find seat
    let seat = null;
    let seatId = null;
    for (const id in seats) {
      if (seats[id].show_id === showId && seats[id].seat_number === seatNumber) {
        seat = seats[id];
        seatId = id;
        break;
      }
    }

    if (!seat) {
      return res.json({ success: false, message: 'Seat not found' });
    }

    if (seat.status === 'BOOKED') {
      return res.json({ success: false, message: 'Seat is already booked' });
    }

    if (seat.status === 'HELD') {
      if (seat.held_by !== userName) {
        return res.json({ success: false, message: `Seat is held by ${seat.held_by}` });
      }
    }

    // Update seat status
    seat.status = 'HELD';
    seat.held_by = userName;
    seat.held_at = Date.now();

    res.json({ success: true, message: 'Seat locked successfully' });

    // Broadcast to WebSocket clients
    broadcastSeatUpdate(showId);
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Checkout failed' });
  }
});

app.post('/api/confirm', (req, res) => {
  try {
    const { showId, seatNumber, userName } = req.body;

    // Find seat
    let seat = null;
    for (const seatId in seats) {
      if (seats[seatId].show_id === showId && seats[seatId].seat_number === seatNumber) {
        seat = seats[seatId];
        break;
      }
    }

    if (!seat) {
      return res.json({ success: false, message: 'Seat not found' });
    }

    if (seat.status !== 'HELD' || seat.held_by !== userName) {
      return res.json({ success: false, message: 'You do not have this seat locked' });
    }

    // Check if hold has expired
    if (Date.now() - seat.held_at > 30 * 1000) {
      seat.status = 'AVAILABLE';
      seat.held_by = null;
      seat.held_at = null;
      res.json({ success: false, message: 'Hold expired' });
      broadcastSeatUpdate(showId);
      return;
    }

    // Create booking
    const bookingId = uuidv4();
    bookings[bookingId] = {
      id: bookingId,
      show_id: showId,
      seat_number: seatNumber,
      user_name: userName,
      created_at: new Date()
    };

    // Update seat status
    seat.status = 'BOOKED';
    seat.booked_at = Date.now();
    seat.held_by = null;
    seat.held_at = null;

    res.json({ success: true, message: 'Booking confirmed!' });

    // Broadcast to WebSocket clients
    broadcastSeatUpdate(showId);
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Confirmation failed' });
  }
});

// WebSocket connection handler
wss.on('connection', (ws) => {
  let currentShowId = null;

  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data);

      if (message.type === 'SUBSCRIBE') {
        const showId = message.showId;
        currentShowId = showId;

        // Add this connection to the subscribers list
        if (!showSubscribers[showId]) {
          showSubscribers[showId] = new Set();
        }
        showSubscribers[showId].add(ws);

        // Send initial seats state
        const seatsArray = [];
        for (const seatId in seats) {
          const seat = seats[seatId];
          if (seat.show_id === showId) {
            seatsArray.push({
              id: seat.id,
              showId: seat.show_id,
              seatNumber: seat.seat_number,
              status: seat.status,
              heldBy: seat.held_by || undefined,
              heldAt: seat.held_at ? seat.held_at : undefined
            });
          }
        }

        ws.send(JSON.stringify({
          type: 'INITIAL_STATE',
          seats: seatsArray
        }));

        console.log(`Client subscribed to show ${showId}`);
      } else if (message.type === 'CHECKOUT') {
        const { showId, seatNumber, userName } = message;

        // Find seat
        let seat = null;
        for (const id in seats) {
          if (seats[id].show_id === showId && seats[id].seat_number === seatNumber) {
            seat = seats[id];
            break;
          }
        }

        if (!seat) {
          ws.send(JSON.stringify({
            success: false,
            message: 'Seat not found'
          }));
          return;
        }

        if (seat.status === 'BOOKED') {
          ws.send(JSON.stringify({
            success: false,
            message: 'Seat is already booked'
          }));
          return;
        }

        if (seat.status === 'HELD' && seat.held_by !== userName) {
          ws.send(JSON.stringify({
            success: false,
            message: `Seat is held by ${seat.held_by}`
          }));
          return;
        }

        // Update seat
        seat.status = 'HELD';
        seat.held_by = userName;
        seat.held_at = Date.now();

        ws.send(JSON.stringify({
          success: true,
          message: 'Seat locked successfully'
        }));

        // Broadcast to all subscribers
        broadcastSeatUpdate(showId);
      } else if (message.type === 'CONFIRM') {
        const { showId, seatNumber, userName } = message;

        // Find seat
        let seat = null;
        for (const id in seats) {
          if (seats[id].show_id === showId && seats[id].seat_number === seatNumber) {
            seat = seats[id];
            break;
          }
        }

        if (!seat) {
          ws.send(JSON.stringify({
            success: false,
            message: 'Seat not found'
          }));
          return;
        }

        if (seat.status !== 'HELD' || seat.held_by !== userName) {
          ws.send(JSON.stringify({
            success: false,
            message: 'You do not have this seat locked'
          }));
          return;
        }

        // Check if hold has expired
        if (Date.now() - seat.held_at > 30 * 1000) {
          seat.status = 'AVAILABLE';
          seat.held_by = null;
          seat.held_at = null;
          ws.send(JSON.stringify({
            success: false,
            message: 'Hold expired'
          }));
          broadcastSeatUpdate(showId);
          return;
        }

        // Create booking
        const bookingId = uuidv4();
        bookings[bookingId] = {
          id: bookingId,
          show_id: showId,
          seat_number: seatNumber,
          user_name: userName,
          created_at: new Date()
        };

        // Update seat
        seat.status = 'BOOKED';
        seat.booked_at = Date.now();
        seat.held_by = null;
        seat.held_at = null;

        ws.send(JSON.stringify({
          success: true,
          message: 'Booking confirmed!'
        }));

        // Broadcast to all subscribers
        broadcastSeatUpdate(showId);
      }
    } catch (err) {
      console.error('WebSocket message error:', err);
    }
  });

  ws.on('close', () => {
    // Remove from subscribers
    if (currentShowId && showSubscribers[currentShowId]) {
      showSubscribers[currentShowId].delete(ws);
      if (showSubscribers[currentShowId].size === 0) {
        delete showSubscribers[currentShowId];
      }
    }
    console.log('Client disconnected');
  });
});

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});