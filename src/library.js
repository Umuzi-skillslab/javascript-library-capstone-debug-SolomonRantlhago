let books = [];  
let members = []; 
const LATE_FEE_PER_DAY = 0.50;
const MAX_BOOKS_PER_MEMBER = 5;  

/*
Base Book Class
Models core physical catalog items, copy availability, and basic tracking metrics.
 */
class Book {
    constructor(isbn, title, author, year, copies,category) {
        this.isbn = isbn;
        this.title = title;
        this.author = author;
        this.year = year;
        this.totalCopies = copies;
        this.availableCopies = copies;
        this.checkedOut = [];
        this.category = category;
        this.isDigital = false;
    }

    // Returns true if at least one copy is available for checkout
    isAvailable() {
        return this.availableCopies > 0;
    }

    // Returns a plain-text summary of the book used in confirm dialogs
    getInfo() {
        return `
            Title:  ${this.title}
            Author: ${this.author}
            Year:   ${this.year}
            ISBN:   ${this.isbn}
            `;
    }

    // Registers a checkout record and decrements availableCopies; returns false if unavailable
    checkOut(memberId) {
        if (!this.isAvailable()) {
            return false;
        }

        this.checkedOut.push({memberId,checkoutDate: new Date(), isbn: this.isbn});
        this.availableCopies = this.availableCopies - 1;
        return true;
    }
}

/*
DigitalBook Class (Subclass of Book)
Models electronic books with infinite availability, downloading logs, and digital properties.
*/
class DigitalBook extends Book {
    constructor(isbn, title, author, year, fileSize, format,category) {
        super(isbn, title, author, year, Infinity,category);
        this.fileSize = fileSize;
        this.format = format;
        this.isDigital = true;
    }

    // Pushes a download record to checkedOut; digital books always succeed
    download(memberId) {
        this.checkedOut.push({ memberId, checkoutDate: new Date(), isbn: this.isbn, });
        return true;
    }
}

/*
Base Member Class
Manages standard membership durations, member info summaries, and borrowing qualification logic.
*/
class Member {
    constructor(id, name, email, membershipType,joinDate=new Date()) {
        this.id = id;
        this.name = name;
        this.email = email;
        this.membershipType = membershipType;
        this.borrowedBooks = [];
        this.downloads = [];
        this.joinDate = joinDate; 
    }

    // Returns a human-readable membership duration in hours, days, or months
    getMembershipDuration() {
        const now = new Date();
        const diffMs = now - new Date(this.joinDate);
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

        if (diffDays === 0) {
            const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
            return `${diffHours} hour${diffHours !== 1 ? "s" : ""}`;
        }

        if (diffDays > 31) {
            const diffMonths = Math.floor(diffDays / 30);
            return `${diffMonths} month${diffMonths !== 1 ? "s" : ""}`;
        }

        return `${diffDays} day${diffDays !== 1 ? "s" : ""}`;
    }

    // Returns a formatted plain-text summary used in borrow confirm dialogs
    getMemberInfo() {
        const { id, name, email, membershipType, borrowedBooks, downloads } = this;
        const borrowedCount  = borrowedBooks.length;
        const downloadCount  = downloads.length;
        const memberLimit    = membershipType === 'premium' ? 10 : MAX_BOOKS_PER_MEMBER;

        return `
            Member   : #${id}
            Name     : ${name}
            Email    : ${email}
            Type     : ${membershipType.charAt(0).toUpperCase() + membershipType.slice(1)}
            Borrowed : ${borrowedCount} / ${memberLimit} book(s)
            Downloads: ${downloadCount} book(s)`;
    }

    // Validates whether the member is eligible to borrow or download the given book
    canBorrow(book) {
        if (book.isDigital) {
            const alreadyDownloaded = this.downloads.some(entry => entry.isbn === book.isbn);
            if (alreadyDownloaded) {
                return { success: false, message: `You have already downloaded "${book.title}"` };
            }
        } else {
            const alreadyBorrowed = this.borrowedBooks.some(entry => entry.isbn === book.isbn);
            if (alreadyBorrowed) {
                return { success: false, message: `You have already borrowed "${book.title}"` };
            }

            if (this.borrowedBooks.length >= MAX_BOOKS_PER_MEMBER) {
                return { success: false, message: `${this.name} has reached the borrowing limit of ${MAX_BOOKS_PER_MEMBER} books` };
            }
        }

        return { success: true, message: 'OK' };
    }
}

/*
PremiumMember Class (Subclass of Member)
Overrides base capabilities to inject maximum books to be borrowed and discount rates
*/
class PremiumMember extends Member {
    constructor(id, name, email,joinDate=new Date()) {
        super(id, name, email, "premium",joinDate);
        this.maxBooks = 10;        
        this.discountRate = 0.2;   
        this.priorityHolds = true; 
    }

    // Overrides Member.canBorrow to apply the higher premium borrowing limit
    canBorrow(book) {
        if (book.isDigital) {
            const alreadyDownloaded = this.downloads.some(entry => entry.isbn === book.isbn);
            if (alreadyDownloaded) {
                return { success: false, message: `You have already downloaded "${book.title}"` };
            }
        } else {
            const alreadyBorrowed = this.borrowedBooks.some(entry => entry.isbn === book.isbn);
            if (alreadyBorrowed) {
                return { success: false, message: `You have already borrowed "${book.title}"` };
            }

            if (this.borrowedBooks.length >= this.maxBooks) {
                return { success: false, message: `${this.name} has reached the borrowing limit of ${this.maxBooks} books` };
            }
        }
        
        return { success: true, message: 'OK' }
    }

}

//Scans all checked-out books and returns those past their loan period matching the threshold
function findOverdueBooks(overduePeriod) {
    const thresholdDays = overduePeriod === 'all' ? 0 : parseInt(overduePeriod, 10);
    const today         = new Date();
    const msPerDay      = 1000 * 60 * 60 * 24;
    const overdueItems  = [];

    for (const book of books) {
        for (const record of book.checkedOut) {
            const checkedOutDate = new Date(record.checkoutDate);
            const daysDiff       = Math.floor((today - checkedOutDate) / msPerDay);
            const member         = findMemberById(record.memberId);
            
            if (!member) continue; 

            const isDigital = book.isDigital;
            let loanPeriod;

            if (isDigital) {
                const downloadEntry = member.downloads.find(entry => entry.isbn === book.isbn);
                if (!downloadEntry) continue;
                loanPeriod = parseInt(downloadEntry.expirePeriod, 10);
            } else {
                const borrowEntry = member.borrowedBooks.find(entry => entry.isbn === book.isbn);
                if (!borrowEntry) continue;
                loanPeriod = parseInt(borrowEntry.loanPeriod, 10);
            }

            if (typeof loanPeriod !== 'number' || Number.isNaN(loanPeriod)) {
                return { success: false, message: `Invalid loan period record for book: ${book.title}` };
            }

            const daysOverdue = daysDiff - loanPeriod;

            if (daysDiff > loanPeriod) {
                if (daysOverdue >= thresholdDays) {
                    let fineValue = null;

                    if (!isDigital) {
                        const fineResult = calculateFineAmount(member, daysOverdue);
                        if (!fineResult.success) {
                            return fineResult;
                        }
                        fineValue = fineResult.message;
                    }

                    overdueItems.push({
                        bookTitle  : book.title,
                        isbn       : book.isbn,
                        memberName : member.name,
                        memberId   : record.memberId,
                        daysOverdue,
                        fine       : fineValue,
                        isDigital  : isDigital
                    });
                }
            }
        }
    }

    return { success: true, message: overdueItems };
}

// Processes a list of ISBNs to return for a member, prompting for fine payment if overdue
function processReturnQueue(memberReturnBooks) {
    const returnedTitles = [];
    const member = findMemberById(memberReturnBooks.memberId);
    if (!member) return {success: false, message: `The record of the member ${memberReturnBooks.memberId} is not found`};

    for (const item of memberReturnBooks.isbns) {

        const book   = findBookByISBN(item);
        const checkedOutBook = book.checkedOut.find(record => record.memberId === member.id);
        if (!checkedOutBook) {                  
            returnedTitles.push(`${book.title} (no checkout record found)`);
            continue;
        }
        const today = new Date();
        const checkedOutBookDate = new Date(checkedOutBook.checkoutDate); 
        const msPerDay = 1000 * 60 * 60 * 24;
        const daysDiff = Math.floor((today - checkedOutBookDate) / msPerDay);
        const loanPeriod = parseInt(member.borrowedBooks.find(entry => entry.isbn === book.isbn).loanPeriod,10);

        if (typeof loanPeriod !== 'number' || Number.isNaN(loanPeriod)) {
            return { success: false, message: `Invalid loan period record for book: ${book.title}` };
        }

        if (daysDiff > loanPeriod) {
            const daysLate   = daysDiff - loanPeriod;
            const fineAmount = calculateFineAmount(member, daysLate);

            if(!fineAmount.success){
                return fineAmount;
            }
            const confirmed = window.confirm(
                `${formatBookInfo(book)}\nThis book is ${daysLate} day(s) overdue.\nFine: R${fineAmount.message}\n
                Click OK to confirm the member has paid the fine.`);

            if (!confirmed) {
                continue;
            }
        }

        book.availableCopies++;
        book.checkedOut = book.checkedOut.filter(record => record.memberId !== member.id);
        member.borrowedBooks = member.borrowedBooks.filter(b => b.isbn !== item);  

        returnedTitles.push(book.title);
    }
    if(returnedTitles.length > 0){
        return { success: true, message: `${member.name} successfully returned: ${returnedTitles.join(', ')}` }
    }else{
        return { success: false, message: 'No books were returned' };
    }
}

//Recursive function: filters books by category using index-based traversal.

function searchBooksByCategory(bookList, category, index = 0) {

    if (index >= bookList.length) {
        return [];
    }

    if (!bookList[index]) {
        return [];
    }

    if (bookList[index].category === category) {
        return [bookList[index]].concat(searchBooksByCategory(bookList, category, index + 1));
    }

    return searchBooksByCategory(bookList, category, index + 1);
}

// Recursive function: filters members by membership type, skipping null entries
function searchMembersByType(memberList, type, index = 0) {

    if (index >= memberList.length) {
        return [];
    }

    if (!memberList[index]) {
        return searchMembersByType(memberList, type, index + 1);
    }

    if (memberList[index].membershipType === type) {
        return [memberList[index]].concat(searchMembersByType(memberList, type, index + 1));
    }

    return searchMembersByType(memberList, type, index + 1);
}

//Higher-order function: accepts a predicate and filters the global books array.
function filterBooks(predicate) {
    return books.filter(predicate);
}

//Higher-order function: accepts a callback and iterates over every book in the global array
function iterateBooks(callback) {
    books.forEach(callback);
}

//Higher-order function: generic filter over any list with a caller-supplied predicate
function filterCollection(list, predicate) {
    return list.filter(predicate);
}

//Higher-order function: wraps members.find with a custom predicate for flexible lookups
function findMember(predicate) {
    return members.find(predicate);
}

// Returns all books whose author name includes the search term (case-insensitive)
function getBooksByAuthor(authorName) {
    const matchedBooks = [];
    const lowerAuthor = authorName.toLowerCase();
    
    for (const book of books) {
        if (book.author.toLowerCase().includes(lowerAuthor)) {
            matchedBooks.push(book);
        }
    }
    return matchedBooks;
}

// Returns all books whose title includes the search term (case-insensitive)
function getBooksByTitle(bookTitle){
    const matchedBooks = [];
    const lowerTitle = bookTitle.toLowerCase();
    
    for (const book of books) {
        if (book.title.toLowerCase().includes(bookTitle)) {
            matchedBooks.push(book);
        }
    }
    return matchedBooks;
}

// Sums all outstanding late fees for a member's currently borrowed books
function calculateTotalLateFees(memberRecord) {
    const today    = new Date();
    const msPerDay = 1000 * 60 * 60 * 24;
    
    const result = memberRecord.borrowedBooks.reduce((acc, item) => {
        if (acc.error) return acc;

        const book = findBookByISBN(item.isbn);
        if (!book) return acc;

        const checkedOutBook = book.checkedOut.find(record => record.memberId === memberRecord.id);
        if (!checkedOutBook) return acc;

        const checkedOutDate = new Date(checkedOutBook.checkoutDate);
        const daysDiff       = Math.floor((today - checkedOutDate) / msPerDay);
        const loanPeriod     = parseInt(item.loanPeriod, 10);

        if (typeof loanPeriod !== 'number' || Number.isNaN(loanPeriod)) {
            return { error: true, message: `Invalid loan period record for book: ${book.title}` };
        }

        const daysOverdue = daysDiff - loanPeriod;

        if (daysOverdue > 0) {

            const amount = calculateFineAmount(memberRecord, daysOverdue);
            
            if (!amount.success) {
                return { error: true, message: amount.message };
            }
            
            acc.fineAmount += amount.message;
        }

        return acc;
    }, { fineAmount: 0, error: false, message: "" }); 

    if (result.error) {
        return { success: false, message: result.message };
    }

    return { success: true, message: result.fineAmount };
}

//Pure function: merges three category arrays into one flat collection.
function combineBookCollections(fiction, nonFiction, reference) {
    return [...fiction, ...nonFiction, ...reference];
}

//Pure function: delegates to book.getInfo() for plain-text book representation.
function formatBookInfo(book) {

    return book.getInfo();
}

// Appends one or more new book instances to the global books array
function addMultipleBooks(...newBooks) {
    books.push(...newBooks);
}

// Appends a new member instance to the global members array
function addMember(member) {
    members.push(member);
}

// Updates name, email, and membership type on a member; handles premium property upgrades and downgrades
function updateMemberInfo(member, updates) {
    const { name, email, membershipType } = updates;

    member.name  = name;
    member.email = email;

    if (membershipType !== member.membershipType) {
        if (membershipType === 'premium') {
            member.membershipType = 'premium';
            member.maxBooks       = 10;
            member.discountRate   = 0.2;
            member.priorityHolds  = true;
        } else {
            member.membershipType = 'regular';
            delete member.maxBooks;
            delete member.discountRate;
            delete member.priorityHolds;
        }
    }

    return member;
}

//Validates inputs, confirms with the user, then delegates to book.checkOut or book.download
function borrowBook(memberId,isbn,loanPeriod) {
    try {
        if (typeof memberId !== 'number'|| Number.isNaN(memberId)) {
            return { success: false, message: `memberId must be a number, got ${typeof memberId}` };
        }
        if (typeof isbn !== 'string') {
            return { success: false, message: `isbn must be a string, got ${typeof isbn}` };
        }
        if (typeof loanPeriod !== 'number' || Number.isNaN(loanPeriod)) {
            return { success: false, message: `loanPeriod must be a number, got ${typeof loanPeriod}` };
        }

        const member = findMemberById(memberId);
        if (!member) {
            return { success: false, message: `The record of the member #${memberId} was not found` };
        }
        
        const book = findBookByISBN(isbn);
        if (!book) {
            return { success: false, message: `The book with ISBN ${isbn} was not found in the catalogue` };
        }

        const canBorrowResult = member.canBorrow(book);
        if (!canBorrowResult.success) {
            return canBorrowResult;
        }

         const confirmed = window.confirm(
            `Confirm borrow?\n${member.getMemberInfo()}\n${formatBookInfo(book)}`);

        if (!confirmed) return { success: false, message: 'Borrow cancelled' };

        if (book.isDigital) {
            book.download(memberId);
            member.downloads.push({'isbn':isbn, 'expirePeriod':loanPeriod});
            return { success: true, message: `"${book.title}" downloaded successfully by ${member.name}` };
        } else {
            if(book.checkOut(memberId)){
                 member.borrowedBooks.push({'isbn':isbn, 'loanPeriod':loanPeriod});
                 return { success: true, message: `"${book.title}" borrowed successfully by ${member.name} must return before ${loanPeriod} days` };
            }
        }

    } catch(e) {
        return { success: false, message: e.message };
    }
}

//Looks up a member by ID using the findMember higher-order function
function findMemberById(id) {
    return findMember(member => member.id === id);
}

// Iterates books with a for-of loop and returns the first match by ISBN, or null
function findBookByISBN(isbn) {
    
    for (const book of books) {
        if(book.isbn ===isbn){
            return book;
        }
    }

    return null;
}
// Tracks aggregate library metrics; methods update, summarise, and rank books and members
const LibraryStats = {
    totalMembers : 0,
    totalBorrowings: 0,
    totalPhysicalBooks : 0,
    totalDigitalBooks : 0,
    totaldownloaded : 0,

    // Returns max and min checkout counts across all books
    getBookStats: function() {
        const checkoutCounts = books.map(book => book.checkedOut.length);
        return {
            max: Math.max(...checkoutCounts), 
            min: Math.min(...checkoutCounts),  
        };
    },

    // Returns titles of physical books that currently have available copies
    getAvailableBooks: function() {
        const available = [];
        for (const book of books) {
            if (book.isAvailable() && !book.isDigital) {
                available.push(book.title);
            }
        }
        return available;
    },

    // Resets all counters then recomputes from the live books and members arrays
    updateStats: function() {
        this.totalPhysicalBooks = 0;
        this.totalDigitalBooks  = 0;
        this.totalBorrowings    = 0;
        this.totaldownloaded    = 0;
        this.totalMembers       = members.length;
        iterateBooks(book =>{
            if(book instanceof DigitalBook){
                this.totalDigitalBooks++;
                this.totaldownloaded+=book.checkedOut.length;
            }else{
                this.totalPhysicalBooks++;
                this.totalBorrowings+=book.checkedOut.length;
            }
        })
    },
    
    // Returns the physical book(s) with most active checkouts and digital book(s) with most downloads
    getMostPopularBook: function() {
        if (books.length === 0) return { borrowed: [], downloaded: [] };

        const physicalBooks = books.filter(book => !book.isDigital);
        const digitalBooks  = books.filter(book =>  book.isDigital);

        const maxBorrowed = physicalBooks.length > 0
            ? Math.max(...physicalBooks.map(book => book.checkedOut.length))
            : 0;

        const mostBorrowed = maxBorrowed > 0
            ? physicalBooks.filter(book => book.checkedOut.length === maxBorrowed)
            : [];

        const maxDownloaded = digitalBooks.length > 0
            ? Math.max(...digitalBooks.map(book => book.checkedOut.length))
            : 0;

        const mostDownloaded = maxDownloaded > 0
            ? digitalBooks.filter(book => book.checkedOut.length === maxDownloaded)
            : [];

        return { borrowed: mostBorrowed, downloaded: mostDownloaded };
    }, 

    // Returns a plain object snapshot of the current stat totals
    getSummary: function() {
        const { totalPhysicalBooks, totalDigitalBooks,totalMembers, totalBorrowings,totaldownloaded } = this;
        return { totalPhysicalBooks, totalDigitalBooks,totalMembers, totalBorrowings,totaldownloaded};
    }
};

// Pure function: calculates late fee for overdue days, applying premium discount where applicable
function calculateFineAmount(memberRecord, daysDiff) {
    try {
        if (typeof daysDiff !== 'number' || Number.isNaN(daysDiff)) {
            throw new Error(`daysDiff must be a valid number, got ${typeof daysDiff}`);
        }
        if (typeof memberRecord !== 'object' || memberRecord === null) {
            throw new Error('memberRecord must be a valid object');
        }

        const fee = daysDiff * LATE_FEE_PER_DAY;
        let fineAmount;

        if (memberRecord.membershipType === 'premium') {
            fineAmount = parseFloat((fee * (1 - memberRecord.discountRate)).toFixed(2));
        } else {
            if(memberRecord.membershipType === 'regular'){
                fineAmount = parseFloat(fee.toFixed(2));
            }else{
                throw new Error("membershipType doesn't exit");
            }  
        }

        return { success: true, message: fineAmount };

    } catch (error) {
        return { success: false, message: error.message };
    }
}


export {
    Book, DigitalBook, Member, PremiumMember,
    books, members,
    borrowBook, processReturnQueue, findOverdueBooks,
    findMemberById, findBookByISBN,
    addMultipleBooks, addMember, updateMemberInfo,
    combineBookCollections, calculateTotalLateFees,
    calculateFineAmount, LibraryStats,
    getBooksByTitle, getBooksByAuthor,formatBookInfo,
    filterBooks, filterCollection, iterateBooks,
    searchBooksByCategory, searchMembersByType,
    MAX_BOOKS_PER_MEMBER, LATE_FEE_PER_DAY
};