export const CATEGORY_COLORS = {
  Low: '#BFD8D2',
  Moderate: '#F2C75C',
  High: '#E07B39',
  Extreme: '#A4243B',
};

export const CATEGORY_ORDER = ['Low', 'Moderate', 'High', 'Extreme'];

export const WARD_ZONES = {
  '01': 'North West',
  '02': 'North West',
  '03': 'West',
  '04': 'West',
  '05': 'West',
  '06': 'West',
  '07': 'North West',
  '08': 'North West',
  '09': 'West',
  '10': 'West',
  '11': 'North',
  '12': 'North',
  '13': 'North',
  '14': 'North',
  '15': 'Central',
  '16': 'Central',
  '17': 'Central',
  '18': 'West',
  '19': 'North West',
  '20': 'South West',
  '21': 'Central',
  '22': 'North',
  '23': 'North',
  '24': 'East',
  '25': 'East',
  '26': 'North',
  '27': 'North',
  '28': 'Central',
  '29': 'Central',
  '30': 'West',
  '31': 'West',
  '32': 'South West',
  '33': 'South West',
  '34': 'South West',
  '35': 'South',
  '36': 'South',
  '37': 'South',
  '38': 'East',
  '39': 'East',
  '40': 'East',
  '41': 'East',
  '42': 'South',
  '43': 'East',
  '44': 'South',
  '45': 'South',
  '46': 'South',
  '47': 'South',
  '48': 'East',
};

export const AHMEDABAD_WARDS = [
  { id: '01', name: 'Gota', zone: 'North West' },
  { id: '02', name: 'Chandlodia', zone: 'North West' },
  { id: '03', name: 'Chandkheda', zone: 'West' },
  { id: '04', name: 'Sabarmati', zone: 'West' },
  { id: '05', name: 'Ranip', zone: 'West' },
  { id: '06', name: 'Nava Vadaj', zone: 'West' },
  { id: '07', name: 'Ghatlodia', zone: 'North West' },
  { id: '08', name: 'Thaltej', zone: 'North West' },
  { id: '09', name: 'Naranpura', zone: 'West' },
  { id: '10', name: 'Sardar Patel Stadium', zone: 'West' },
  { id: '11', name: 'Sardarnagar', zone: 'North' },
  { id: '12', name: 'Naroda', zone: 'North' },
  { id: '13', name: 'Saijpurbogha', zone: 'North' },
  { id: '14', name: 'Kubernagar', zone: 'North' },
  { id: '15', name: 'Asarwa', zone: 'Central' },
  { id: '16', name: 'Shahibuag', zone: 'Central' },
  { id: '17', name: 'Shahpur', zone: 'Central' },
  { id: '18', name: 'Navrangpura', zone: 'West' },
  { id: '19', name: 'Bodakdev', zone: 'North West' },
  { id: '20', name: 'Jodhpur', zone: 'South West' },
  { id: '21', name: 'Dariapur', zone: 'Central' },
  { id: '22', name: 'India Colony', zone: 'North' },
  { id: '23', name: 'Thakkarbapa Nagar', zone: 'North' },
  { id: '24', name: 'Nikol', zone: 'East' },
  { id: '25', name: 'Viratnagar', zone: 'East' },
  { id: '26', name: 'Bapunagar', zone: 'North' },
  { id: '27', name: 'Saraspur Rakhial', zone: 'North' },
  { id: '28', name: 'Khadia', zone: 'Central' },
  { id: '29', name: 'Jamalpur', zone: 'Central' },
  { id: '30', name: 'Paldi', zone: 'West' },
  { id: '31', name: 'Vasna', zone: 'West' },
  { id: '32', name: 'Vejalpur', zone: 'South West' },
  { id: '33', name: 'Sarkhej', zone: 'South West' },
  { id: '34', name: 'Maktampura', zone: 'South West' },
  { id: '35', name: 'Behrampura', zone: 'South' },
  { id: '36', name: 'Danilimda', zone: 'South' },
  { id: '37', name: 'Maninagar', zone: 'South' },
  { id: '38', name: 'Gomtipur', zone: 'East' },
  { id: '39', name: 'Amraiwadi', zone: 'East' },
  { id: '40', name: 'Odhav', zone: 'East' },
  { id: '41', name: 'Vastral', zone: 'East' },
  { id: '42', name: 'Indrapuri', zone: 'South' },
  { id: '43', name: 'Bhaipura Hatkeshver', zone: 'East' },
  { id: '44', name: 'Khokhra', zone: 'South' },
  { id: '45', name: 'Isanpur', zone: 'South' },
  { id: '46', name: 'Lambha', zone: 'South' },
  { id: '47', name: 'Vatva', zone: 'South' },
  { id: '48', name: 'Ramol Hathijan', zone: 'East' },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDate(iso) {
  if (!iso) return '';
  let d;
  if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso)) {
    const parts = iso.slice(0, 10).split('-').map(Number);
    if (iso.length === 10) {
      d = new Date(parts[0], parts[1] - 1, parts[2]);
    } else {
      d = new Date(iso);
    }
  } else {
    d = new Date(iso);
  }

  if (isNaN(d.getTime())) return '';
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function formatShortDay(iso) {
  if (!iso) return '';
  let d;
  if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso)) {
    const parts = iso.slice(0, 10).split('-').map(Number);
    if (iso.length === 10) {
      d = new Date(parts[0], parts[1] - 1, parts[2]);
    } else {
      d = new Date(iso);
    }
  } else {
    d = new Date(iso);
  }

  if (isNaN(d.getTime())) return '';
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()}`;
}
